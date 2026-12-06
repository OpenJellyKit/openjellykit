'use client';

/**
 * The files someone has given the site and not yet handed to a tool: what the
 * launcher shows and the header's "files ready" chip counts.
 *
 * Held in this page's memory and nowhere else. Nothing here is written to
 * storage, to the address or to history, and the set is dropped ten minutes
 * after it was last touched, or when the tab closes. File objects are
 * references to the person's files: nothing is copied until a tool reads one.
 */
import type { FileFacts } from '@/lib/file-facts';
import { MAX_SET_FILES, type TreeItem } from '@/lib/file-tree';
import {
  isOffered,
  offerHandoff,
  OFFER_TTL_MS,
  withdrawAllOffers,
  type Handoff,
} from '@/lib/handoff';

export type SetItem = {
  /** Unique within the page, for keys and for focus. Says nothing about the file. */
  id: string;
  file: File;
  relativePath?: string;
  /** Null while the file is being read. */
  facts: FileFacts | null;
  /** The file could not be read at all (moved, or still in a cloud drive). */
  unreadable?: boolean;
};

/** What a tool page already did with part of what was given, so the launcher can say so. */
export type SetContext =
  | { kind: 'took'; title: string; count: number }
  | { kind: 'refused'; title: string }
  /** The tool takes such files, but is in the middle of something. */
  | { kind: 'paused'; title: string };

export type FileSet = {
  items: readonly SetItem[];
  /** Pasted text, when that is what was given instead of files. */
  text: string | null;
  open: boolean;
  context: SetContext | null;
  /** Counts for the lines that say what was left out. */
  system: number;
  truncated: boolean;
  fromFolder: boolean;
  /** The tool these files came out of, which is then not offered for them. */
  from: { toolId: string; title: string } | null;
};

const EMPTY: FileSet = {
  items: [],
  text: null,
  open: false,
  context: null,
  system: 0,
  truncated: false,
  fromFolder: false,
  from: null,
};

let state: FileSet = EMPTY;
let nextId = 1;
/** One hand-off token per group of files shown, for as long as the files stay the same. */
const tokens = new Map<string, string>();
let expiry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function commit(next: FileSet): void {
  // Links made for the old files must not hand out different ones. Opening and
  // closing the launcher changes no files, and a link just followed still has
  // to be honoured after the launcher has closed behind it.
  if (next.items !== state.items || next.text !== state.text) {
    withdrawAllOffers();
    tokens.clear();
  }
  state = next;
  clearTimeout(expiry);
  if (next.items.length > 0 || next.text !== null) {
    expiry = setTimeout(() => commit(EMPTY), OFFER_TTL_MS);
  }
  for (const listener of listeners) listener();
}

export const fileSetStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => state,
  getServerSnapshot: () => EMPTY,
};

export type AddOptions = {
  system?: number;
  truncated?: boolean;
  fromFolder?: boolean;
  context?: SetContext | null;
  from?: { toolId: string; title: string } | null;
  open?: boolean;
};

/**
 * Adds files to the set (to the one already there, when there is one) and
 * returns the items made for them. A set holds at most 2,000 files; the rest
 * are left out and the set says so.
 */
export function addFiles(incoming: readonly TreeItem[], options: AddOptions = {}): SetItem[] {
  const room = Math.max(0, MAX_SET_FILES - state.items.length);
  const added: SetItem[] = incoming.slice(0, room).map((item) => ({
    id: `f${nextId++}`,
    file: item.file,
    ...(item.relativePath ? { relativePath: item.relativePath } : {}),
    facts: null,
  }));
  commit({
    items: [...state.items, ...added],
    // Files replace pasted text: the set is one or the other.
    text: added.length > 0 ? null : state.text,
    open: options.open ?? state.open,
    context: options.context === undefined ? state.context : options.context,
    system: state.system + (options.system ?? 0),
    truncated: state.truncated || options.truncated === true || incoming.length > room,
    fromFolder: state.fromFolder || options.fromFolder === true,
    from: options.from === undefined ? state.from : options.from,
  });
  return added;
}

/** Makes pasted text the set, replacing whatever was there. */
export function setText(text: string, open = true): void {
  commit({ ...EMPTY, text, open });
}

/**
 * A file whose name says one kind and whose contents another, or whose name
 * says nothing at all ("IMG_0001"), is offered the tools for what it is; so it
 * is handed on as what it is. A tool's file input goes by the type a browser
 * guessed from the name, and would turn it away. The name is kept, and the
 * bytes are not copied: the new File wraps the old.
 */
function asDetected(file: File, facts: FileFacts): File {
  if (facts.signals.includes('unknown') || file.type === facts.kind) return file;
  // What a browser reports for a name it cannot place: no type, or "some bytes".
  const untyped = file.type === '' || file.type === 'application/octet-stream';
  if (!facts.signals.includes('mismatch') && !untyped) return file;
  return new File([file], file.name, { type: facts.kind, lastModified: file.lastModified });
}

/** Records what was read from a file. Does nothing if the file has since been removed. */
export function setFacts(results: ReadonlyMap<string, FileFacts | 'unreadable'>): void {
  let changed = false;
  const items = state.items.map((item) => {
    const result = results.get(item.id);
    if (result === undefined) return item;
    changed = true;
    if (result === 'unreadable') return { ...item, facts: null, unreadable: true };
    const { unreadable: _gone, ...rest } = item;
    return { ...rest, file: asDetected(rest.file, result), facts: result };
  });
  if (!changed) return;
  // Not `commit`: facts arriving do not change which files a link stands for.
  state = { ...state, items };
  for (const listener of listeners) listener();
}

/** Removes items and returns them with their places, so the removal can be undone. */
export function removeItems(ids: ReadonlySet<string>): { item: SetItem; index: number }[] {
  const removed: { item: SetItem; index: number }[] = [];
  const items = state.items.filter((item, index) => {
    if (!ids.has(item.id)) return true;
    removed.push({ item, index });
    return false;
  });
  if (removed.length === 0) return removed;
  commit(
    items.length === 0 && state.text === null
      ? { ...EMPTY, open: state.open }
      : { ...state, items },
  );
  return removed;
}

/** Puts removed items back where they were. */
export function restoreItems(removed: readonly { item: SetItem; index: number }[]): void {
  const items = [...state.items];
  for (const { item, index } of removed.toSorted((a, b) => a.index - b.index)) {
    if (!items.some((existing) => existing.id === item.id)) {
      items.splice(Math.min(index, items.length), 0, item);
    }
  }
  commit({ ...state, items });
}

/** Forgets the files a tool has taken. What is left stays ready. */
export function forgetFiles(files: readonly File[]): void {
  const gone = new Set(files);
  const items = state.items.filter((item) => !gone.has(item.file));
  if (items.length === state.items.length) return;
  commit(items.length === 0 ? EMPTY : { ...state, items, open: false, context: null });
}

export function clearSet(): void {
  commit({ ...EMPTY, open: state.open });
}

let openedFromTray = false;

/** Opens the launcher. `tray`: the header's chip asked, and is hidden while the launcher is open. */
export function openLauncher(from?: 'tray'): void {
  if (state.open) return;
  openedFromTray = from === 'tray';
  commit({ ...state, open: true });
}

/**
 * Whether the launcher now opening was asked for by the header's chip. Asked
 * once, as it opens: the chip is gone by then, so focus can go back to the
 * one drawn in its place when the launcher closes.
 */
export function takeOpenedFromTray(): boolean {
  const was = openedFromTray;
  openedFromTray = false;
  return was;
}

/** Closes the launcher. The files stay, under the header's chip. */
export function closeLauncher(): void {
  if (state.open) commit({ ...state, open: false, context: null });
}

/**
 * The token a link carries for one group of the set's files (`key` names the
 * group). The same token for as long as the files stay the same, so drawing
 * the launcher again makes no new offer. `provide` is asked for the files
 * when the link is followed. The token outlives the launcher: a link is
 * followed after the launcher has closed behind it.
 */
export function handoffToken(key: string, provide: () => Handoff | null): string {
  const known = tokens.get(key);
  if (known && isOffered(known)) return known;
  const token = offerHandoff(provide);
  tokens.set(key, token);
  return token;
}

/** For tests: back to nothing, with no timers left running. */
export function resetFileSet(): void {
  commit(EMPTY);
}
