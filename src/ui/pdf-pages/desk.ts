'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  addSource,
  canRedo,
  canUndo,
  commit,
  createHistory,
  emptyPages,
  livePages,
  redo,
  replacePresent,
  undo,
  type PageHistory,
  type PageList,
  type PlannedPage,
  type SourceData,
} from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { openPdf, type PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import type { WriteWorkerApi } from './write.worker';
import { s } from '@/strings/ui/pdf-pages';

/** The most pages one grid holds. Past this, every change would redraw too much to stay quick. */
export const MAX_GRID_PAGES = 5000;

/** Hues that tell files apart, in the order files are added. */
const HUES = [187, 28, 285, 130, 335, 75, 235, 5];

/** How a file is protected. A protected file can be looked at here but not saved from. */
export type Protection = 'none' | 'password' | 'restricted';

export type DeskSource = {
  id: string;
  name: string;
  /** Bytes. */
  size: number;
  /** "A", "B", …: what its pages are labelled with when there are several files. */
  letter: string;
  hue: number;
  pageCount: number;
  /** Width over height of its first page: the shape pages take until their own is known. */
  aspect: number;
  /** Size of its first page in points, as displayed. */
  firstPage: { width: number; height: number };
  protection: Protection;
};

/** A file on its way in: being opened, waiting for a password, or turned away. */
export type IntakeItem = {
  id: string;
  name: string;
  /** Bytes. */
  size: number;
  status: 'opening' | 'locked' | 'failed';
  /** The file has asked for a password, whether or not one is being tried right now. */
  asked?: boolean;
  /** A password was tried and did not open the file. */
  wrongPassword?: boolean;
  error?: unknown;
};

export type WriteOptions = {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
};

export type PageDesk = {
  list: PageList;
  sources: readonly DeskSource[];
  intake: readonly IntakeItem[];
  canUndo: boolean;
  canRedo: boolean;
  /** Makes a change as one undoable step. A change of selection alone takes no step. */
  apply(change: (list: PageList) => PageList): void;
  /** Makes a change with no step of its own: one move of several, before `settle`. */
  nudge(change: (list: PageList) => PageList): void;
  /** Records everything since `origin` as a single step. */
  settle(origin: PageList): void;
  undo(): void;
  redo(): void;
  /** Opens files and adds their pages. Check them against the tool's limits first. */
  addFiles(files: readonly File[]): void;
  /** Tries a password on a file that is waiting for one. */
  unlock(id: string, password: string): void;
  /** Lets go of a file that failed or that nobody has the password for. */
  dismiss(id: string): void;
  /** Closes every file and empties the grid. */
  reset(): void;
  /** The open document of a file, for drawing its pages. */
  reader(source: string): PDFDocumentProxy | undefined;
  /** Writes one PDF per part, in a worker. Aborting the signal stops it at once. */
  write(parts: readonly (readonly PlannedPage[])[], options?: WriteOptions): Promise<Blob[]>;
  /** Protected files that kept pages come from: while there are any, nothing can be saved. */
  blockedBy: readonly DeskSource[];
  /** How many bytes and files are held, for the limit checks. */
  held: { count: number; bytes: number };
};

type Action =
  | { type: 'apply' | 'nudge'; change: (list: PageList) => PageList }
  | { type: 'settle'; origin: PageList }
  | { type: 'add'; source: string; pageCount: number }
  | { type: 'undo' | 'redo' | 'reset' };

function reduce(history: PageHistory, action: Action): PageHistory {
  switch (action.type) {
    case 'apply':
      return commit(history, action.change(history.present));
    case 'nudge':
      return replacePresent(history, action.change(history.present));
    case 'settle':
      return commit({ ...history, present: action.origin }, history.present);
    case 'add': {
      const next = addSource(history.present, action.source, action.pageCount);
      // The first file is where the history starts: there is nothing to go back to.
      return history.present.sources.length === 0 ? createHistory(next) : commit(history, next);
    }
    case 'undo':
      return undo(history);
    case 'redo':
      return redo(history);
    case 'reset':
      return createHistory(emptyPages());
  }
}

/** "A" to "Z", then "AA", "AB"… */
export function sourceLetter(index: number): string {
  let letter = '';
  for (let rest = Math.max(0, Math.trunc(index)); ; rest = Math.floor(rest / 26) - 1) {
    letter = String.fromCharCode(65 + (rest % 26)) + letter;
    if (rest < 26) break;
  }
  return letter;
}

function needsPassword(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && cause.name === 'PasswordException';
}

const writer = createWorkerClient<WriteWorkerApi>(
  () => new Worker(new URL('./write.worker.ts', import.meta.url), { type: 'module' }),
);

/**
 * The state behind a page grid: the open files, the list of their pages with
 * its undo history, and the way in and out. One per tool.
 */
export function usePageDesk(): PageDesk {
  const [history, dispatch] = useReducer(reduce, undefined, () => createHistory(emptyPages()));
  const [sources, setSources] = useState<readonly DeskSource[]>([]);
  const [intake, setIntake] = useState<readonly IntakeItem[]>([]);

  const files = useRef(new Map<string, File>());
  const readers = useRef(new Map<string, PDFDocumentProxy>());
  /** Opens run one after another, so pages arrive in the order the files were given. */
  const chain = useRef<Promise<void>>(Promise.resolve());
  /** Goes up at every reset: work started before it is thrown away when it lands. */
  const generation = useRef(0);
  const minted = useRef(0);
  /**
   * Pages in the grid: the list's length, plus a file's pages from the moment it is let in
   * until the list has them. Copies and blank pages count, so adding a file can never take
   * the grid past MAX_GRID_PAGES.
   */
  const laidOut = useRef(0);

  const closeAll = useCallback(() => {
    generation.current += 1;
    for (const pdf of readers.current.values()) void pdf.loadingTask.destroy();
    readers.current.clear();
    files.current.clear();
    laidOut.current = 0;
  }, []);

  useEffect(() => closeAll, [closeAll]);

  const open = useCallback(async (id: string, password?: string): Promise<void> => {
    const file = files.current.get(id);
    const started = generation.current;
    if (!file) return;
    const mark = (change: Partial<IntakeItem>): void =>
      setIntake((current) =>
        current.map((item) => (item.id === id ? { ...item, ...change } : item)),
      );
    let pdf: PDFDocumentProxy | undefined;
    try {
      try {
        pdf = await openPdf(await readBytes(file), { password });
      } catch (error) {
        if (needsPassword(error)) throw error;
        // The reader's own message does not say which of several files it means.
        throw new ToolError(s.unreadable(file.name), { detail: s.unreadableDetail, cause: error });
      }
      if (generation.current !== started || !files.current.has(id)) {
        void pdf.loadingTask.destroy();
        return;
      }
      if (pdf.numPages < 1) throw new ToolError(s.noPagesFound(file.name));
      if (laidOut.current + pdf.numPages > MAX_GRID_PAGES) {
        throw new ToolError(s.tooManyPages(MAX_GRID_PAGES), { detail: s.tooManyPagesDetail });
      }
      // Says how the file is encrypted, if it is; a file that hides it is found out on saving.
      const info = await pdf.getMetadata().then(
        (metadata) => metadata.info as { EncryptFilterName?: unknown },
        () => ({}) as { EncryptFilterName?: unknown },
      );
      const firstPage = await pdf.getPage(1);
      let first: { width: number; height: number };
      try {
        first = firstPage.getViewport({ scale: 1 });
      } finally {
        firstPage.cleanup();
      }
      if (generation.current !== started || !files.current.has(id)) {
        void pdf.loadingTask.destroy();
        return;
      }
      const opened = pdf;
      const protection: Protection =
        password !== undefined ? 'password' : info.EncryptFilterName ? 'restricted' : 'none';
      laidOut.current += opened.numPages;
      readers.current.set(id, opened);
      setSources((current) => [
        ...current,
        {
          id,
          name: file.name,
          size: file.size,
          letter: sourceLetter(current.length),
          hue: HUES[current.length % HUES.length] ?? 187,
          pageCount: opened.numPages,
          aspect: first.width > 0 && first.height > 0 ? first.width / first.height : 0.707,
          firstPage: { width: first.width, height: first.height },
          protection,
        },
      ]);
      dispatch({ type: 'add', source: id, pageCount: opened.numPages });
      setIntake((current) => current.filter((item) => item.id !== id));
    } catch (error) {
      void pdf?.loadingTask.destroy();
      if (generation.current !== started) return;
      if (needsPassword(error)) {
        mark({ status: 'locked', asked: true, wrongPassword: password !== undefined });
      } else {
        files.current.delete(id);
        mark({ status: 'failed', error });
      }
    }
  }, []);

  const addFiles = useCallback(
    (incoming: readonly File[]) => {
      const items = incoming.map((file) => {
        const id = `f${minted.current}`;
        minted.current += 1;
        files.current.set(id, file);
        return { id, name: file.name, size: file.size, status: 'opening' as const };
      });
      if (items.length === 0) return;
      setIntake((current) => [...current, ...items]);
      chain.current = chain.current.then(async () => {
        for (const item of items) await open(item.id);
      });
    },
    [open],
  );

  const unlock = useCallback(
    (id: string, password: string) => {
      setIntake((current) =>
        current.map((item) =>
          item.id === id ? { ...item, status: 'opening', wrongPassword: false } : item,
        ),
      );
      chain.current = chain.current.then(() => open(id, password));
    },
    [open],
  );

  const dismiss = useCallback((id: string) => {
    files.current.delete(id);
    setIntake((current) => current.filter((item) => item.id !== id));
  }, []);

  const reset = useCallback(() => {
    closeAll();
    setSources([]);
    setIntake([]);
    dispatch({ type: 'reset' });
  }, [closeAll]);

  const write = useCallback(
    async (
      parts: readonly (readonly PlannedPage[])[],
      options: WriteOptions = {},
    ): Promise<Blob[]> => {
      const used = new Set<string>();
      for (const page of parts.flat()) if (!('blank' in page)) used.add(page.source);
      const data: SourceData[] = [];
      const buffers: ArrayBuffer[] = [];
      for (const [id, file] of files.current) {
        if (!used.has(id)) continue;
        options.signal?.throwIfAborted();
        const bytes = await readBytes(file);
        data.push({ id, name: file.name, data: bytes });
        buffers.push(bytes.buffer);
      }
      // Progress travels on a channel of its own and can arrive after the result it led up
      // to. Reported then, it would put a finished job back to "writing".
      let running = true;
      const { onProgress } = options;
      const report = onProgress
        ? workerCallback((done: number, total: number) => {
            if (running) onProgress(done, total);
          })
        : undefined;
      try {
        const written = await writer.run(
          (api) =>
            api.write(
              transfer(data, buffers),
              parts.map((part) => [...part]),
              report,
            ),
          options.signal,
        );
        return written.map((bytes) => bytesToBlob(bytes, 'application/pdf'));
      } finally {
        running = false;
        // The worker holds every file it parsed. Ending it gives that memory back.
        writer.terminate();
      }
    },
    [],
  );

  const list = history.present;
  useEffect(() => {
    laidOut.current = list.pages.length;
  }, [list.pages.length]);
  const blockedBy = useMemo(() => {
    const used = new Set(livePages(list).map((page) => page.source));
    return sources.filter((source) => source.protection !== 'none' && used.has(source.id));
  }, [list, sources]);

  const held = useMemo(() => {
    // A file that was turned away is no longer held, though its notice is still shown.
    const kept = [...sources, ...intake.filter((item) => item.status !== 'failed')];
    return { count: kept.length, bytes: kept.reduce((sum, file) => sum + file.size, 0) };
  }, [sources, intake]);

  // These never change, so a component that only acts on the desk need not follow its state.
  const steps = useMemo(
    () => ({
      apply: (change: (list: PageList) => PageList) => dispatch({ type: 'apply', change }),
      nudge: (change: (list: PageList) => PageList) => dispatch({ type: 'nudge', change }),
      settle: (origin: PageList) => dispatch({ type: 'settle', origin }),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
      reader: (source: string) => readers.current.get(source),
    }),
    [],
  );

  return useMemo(
    () => ({
      ...steps,
      list,
      sources,
      intake,
      canUndo: canUndo(history),
      canRedo: canRedo(history),
      addFiles,
      unlock,
      dismiss,
      reset,
      write,
      blockedBy,
      held,
    }),
    [
      steps,
      list,
      sources,
      intake,
      history,
      addFiles,
      unlock,
      dismiss,
      reset,
      write,
      blockedBy,
      held,
    ],
  );
}
