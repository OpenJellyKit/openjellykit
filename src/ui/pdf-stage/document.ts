'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { openPdf, type PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { s } from '@/strings/ui/pdf-stage';

/** How a file is protected: not at all, by a password to open it, or by restrictions only. */
export type StageProtection = 'none' | 'password' | 'restricted';

export type OpenedPdf = {
  /** The file as it was given. */
  file: File;
  /** The reader's handle on the document, for drawing pages and reading text. */
  pdf: PDFDocumentProxy;
  pageCount: number;
  /** The file's bytes, kept for whoever writes the result. Never changed here. */
  bytes: Uint8Array<ArrayBuffer>;
  protection: StageProtection;
};

export type PdfFileState =
  | { status: 'opening' }
  /** The file asks for a password. `trying` while one is being tried. */
  | { status: 'locked'; wrongPassword: boolean; trying: boolean }
  | ({ status: 'ready' } & OpenedPdf)
  | { status: 'failed'; error: unknown };

export type PdfFile = {
  state: PdfFileState;
  /** Tries a password on a file that is waiting for one. */
  unlock(password: string): void;
};

function needsPassword(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && cause.name === 'PasswordException';
}

type Session = {
  /** False once the file changed or the component went away. */
  live: boolean;
  bytes: Uint8Array<ArrayBuffer> | null;
  pdf: PDFDocumentProxy | null;
};

/**
 * One attempt at opening `source` for a session: the state to show next, or
 * null when the session ended meanwhile (the reader is then destroyed, not
 * handed over).
 */
async function attempt(
  run: Session,
  source: File,
  password?: string,
): Promise<PdfFileState | null> {
  let pdf: PDFDocumentProxy | undefined;
  try {
    run.bytes ??= await readBytes(source);
    if (!run.live) return null;
    try {
      // The reader takes over the buffer it is given, so it gets a copy.
      pdf = await openPdf(run.bytes.slice(), { password });
    } catch (error) {
      if (needsPassword(error)) throw error;
      if (error instanceof ToolError && error.retry) throw error;
      throw new ToolError(s.unreadable(source.name), { detail: s.unreadableDetail, cause: error });
    }
    if (!run.live) {
      void pdf.loadingTask.destroy();
      return null;
    }
    if (pdf.numPages < 1) throw new ToolError(s.noPages(source.name));
    // Says how the file is encrypted, if it is.
    const info = await pdf.getMetadata().then(
      (metadata) => metadata.info as { EncryptFilterName?: unknown },
      () => ({}) as { EncryptFilterName?: unknown },
    );
    if (!run.live) {
      void pdf.loadingTask.destroy();
      return null;
    }
    run.pdf = pdf;
    return {
      status: 'ready',
      file: source,
      pdf,
      pageCount: pdf.numPages,
      bytes: run.bytes,
      protection:
        password !== undefined ? 'password' : info.EncryptFilterName ? 'restricted' : 'none',
    };
  } catch (error) {
    void pdf?.loadingTask.destroy();
    if (!run.live) return null;
    return needsPassword(error)
      ? { status: 'locked', wrongPassword: password !== undefined, trying: false }
      : { status: 'failed', error };
  }
}

/**
 * Opens one PDF for looking at, with pdf.js, and lets go of it when the file
 * changes or the component goes away. A file that asks for a password waits
 * for `unlock`; the password goes to the reader and is kept nowhere else.
 *
 * Every step checks that it still belongs to the file on show, so a second
 * file chosen while the first is opening never has the first one's pages
 * arrive under it, and a development double mount leaves nothing open.
 */
export function usePdfFile(file: File): PdfFile {
  const [state, setState] = useState<PdfFileState>({ status: 'opening' });
  // The file the state above belongs to. A new file starts again from "opening".
  const [shownFile, setShownFile] = useState(file);
  if (shownFile !== file) {
    setShownFile(file);
    setState({ status: 'opening' });
  }
  const session = useRef<Session | null>(null);

  useEffect(() => {
    const run: Session = { live: true, bytes: null, pdf: null };
    session.current = run;
    void attempt(run, file).then((next) => {
      if (next && run.live) setState(next);
    });
    return () => {
      run.live = false;
      void run.pdf?.loadingTask.destroy();
      run.pdf = null;
      run.bytes = null;
      if (session.current === run) session.current = null;
    };
  }, [file]);

  const unlock = useCallback(
    (password: string) => {
      const run = session.current;
      if (!run?.live) return;
      setState({ status: 'locked', wrongPassword: false, trying: true });
      void attempt(run, file, password).then((next) => {
        if (next && run.live) setState(next);
      });
    },
    [file],
  );

  return { state, unlock };
}
