import type { Entry } from './logic';

/*
 * Walking a dropped folder. Browsers hand a dropped folder over as a tree of
 * entries (the File and Directory Entries API, in Chromium, Safari and
 * Firefox alike). Only each file's name and size are taken; nothing is read.
 * The types below are the parts of that API this module uses, so that tests
 * can pass plain objects.
 */

type FileEntryLike = {
  isFile: true;
  isDirectory: false;
  fullPath: string;
  file: (ok: (file: { size: number }) => void, fail: (error: unknown) => void) => void;
};

type DirectoryEntryLike = {
  isFile: false;
  isDirectory: true;
  fullPath: string;
  createReader: () => {
    readEntries: (ok: (entries: EntryLike[]) => void, fail: (error: unknown) => void) => void;
  };
};

export type EntryLike = FileEntryLike | DirectoryEntryLike;

export type ScanResult = { entries: Entry[]; unreadable: number; overLimit: boolean };

export type ScanOptions = {
  /** Most files to collect; the walk stops once there would be more. */
  limit: number;
  signal?: AbortSignal;
  onProgress?: (found: number) => void;
};

function readBatch(reader: ReturnType<DirectoryEntryLike['createReader']>): Promise<EntryLike[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

function sizeOf(entry: FileEntryLike): Promise<number> {
  return new Promise((resolve, reject) => entry.file((file) => resolve(file.size), reject));
}

/** Collects every file under the given entries, depth first, without recursion. */
export async function scanEntries(
  roots: readonly EntryLike[],
  options: ScanOptions,
): Promise<ScanResult> {
  const entries: Entry[] = [];
  let unreadable = 0;
  const stack: EntryLike[] = [...roots].reverse();
  while (stack.length > 0) {
    options.signal?.throwIfAborted();
    const entry = stack.pop();
    if (!entry) break;
    if (entry.isFile) {
      if (entries.length >= options.limit) return { entries, unreadable, overLimit: true };
      try {
        const size = await sizeOf(entry);
        options.signal?.throwIfAborted();
        entries.push({ path: entry.fullPath.replace(/^\/+/, ''), size });
        if (entries.length % 500 === 0) options.onProgress?.(entries.length);
      } catch (error) {
        if (options.signal?.aborted) throw error;
        unreadable++;
      }
      continue;
    }
    const reader = entry.createReader();
    const children: EntryLike[] = [];
    try {
      // readEntries hands over a directory in batches; an empty batch means the end.
      for (;;) {
        const batch = await readBatch(reader);
        if (batch.length === 0) break;
        children.push(...batch);
        options.signal?.throwIfAborted();
      }
    } catch (error) {
      if (options.signal?.aborted) throw error;
      unreadable++;
    }
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i];
      if (child) stack.push(child);
    }
  }
  return { entries, unreadable, overLimit: false };
}

/** Files chosen with a picker: their path inside the chosen folder, if there is one. */
export function entriesFromFiles(
  files: readonly { name: string; size: number; webkitRelativePath?: string }[],
): Entry[] {
  return files.map((file) => ({ path: file.webkitRelativePath || file.name, size: file.size }));
}
