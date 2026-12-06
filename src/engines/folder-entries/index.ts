/**
 * Folder entries: turning a dropped or picked folder into a flat list of file paths and sizes,
 * plus every folder seen (so empty folders are known too). Nothing is read but names and sizes.
 *
 * A dropped folder arrives as a tree of entries (the File and Directory Entries API, which
 * Chromium, Safari and Firefox all implement). A folder chosen with `<input webkitdirectory>`
 * arrives as files whose `webkitRelativePath` holds the path. The types below are only the parts
 * of those APIs this module uses, so tests can pass plain objects and no DOM is needed.
 */

export type FolderFile = { path: string; size: number };

export type FolderScan = {
  files: FolderFile[];
  /** Every folder path seen, without a trailing slash, including empty ones. */
  folders: string[];
  /** Entries the browser refused to read (permissions, vanished files). */
  unreadable: number;
  /** The walk stopped because there were more files than `limit`. */
  overLimit: boolean;
};

export type FileEntryLike = {
  isFile: true;
  isDirectory: false;
  fullPath: string;
  file: (ok: (file: { size: number }) => void, fail: (error: unknown) => void) => void;
};

export type DirectoryEntryLike = {
  isFile: false;
  isDirectory: true;
  fullPath: string;
  createReader: () => {
    readEntries: (ok: (entries: EntryLike[]) => void, fail: (error: unknown) => void) => void;
  };
};

export type EntryLike = FileEntryLike | DirectoryEntryLike;

export type WalkOptions = {
  /** Most files to collect. The walk stops, with `overLimit`, as soon as there would be more. */
  limit: number;
  signal?: AbortSignal;
  /** Called every few hundred files with the count so far. */
  onProgress?: (files: number) => void;
};

/** "/photos/2024/" -> "photos/2024". */
export function cleanPath(path: string): string {
  return path.replace(/^\/+|\/+$/g, '');
}

function sizeOf(entry: FileEntryLike): Promise<number> {
  return new Promise((resolve, reject) => entry.file((file) => resolve(file.size), reject));
}

async function readAll(entry: DirectoryEntryLike, signal?: AbortSignal): Promise<EntryLike[]> {
  const reader = entry.createReader();
  const children: EntryLike[] = [];
  // Directories are handed over in batches; an empty batch is the end.
  for (;;) {
    const batch = await new Promise<EntryLike[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) return children;
    children.push(...batch);
    signal?.throwIfAborted();
  }
}

/** Walks dropped entries depth first, with an explicit stack so deep trees cannot overflow. */
export async function walkEntries(
  roots: readonly EntryLike[],
  options: WalkOptions,
): Promise<FolderScan> {
  const scan: FolderScan = { files: [], folders: [], unreadable: 0, overLimit: false };
  const stack = [...roots].reverse();
  for (let entry = stack.pop(); entry; entry = stack.pop()) {
    options.signal?.throwIfAborted();
    if (entry.isFile) {
      if (scan.files.length >= options.limit) return { ...scan, overLimit: true };
      try {
        scan.files.push({ path: cleanPath(entry.fullPath), size: await sizeOf(entry) });
        if (scan.files.length % 500 === 0) options.onProgress?.(scan.files.length);
      } catch {
        scan.unreadable++;
      }
      continue;
    }
    scan.folders.push(cleanPath(entry.fullPath));
    try {
      const children = await readAll(entry, options.signal);
      for (let i = children.length - 1; i >= 0; i--) {
        const child = children[i];
        if (child) stack.push(child);
      }
    } catch (error) {
      if (options.signal?.aborted) throw error;
      scan.unreadable++;
    }
  }
  return scan;
}

/**
 * Files from a picker. With a folder picker each has a `webkitRelativePath` ("photos/a.jpg");
 * loose files have only a name. Folders are inferred from the paths, so empty ones are unknown.
 */
export function scanFromFiles(
  files: readonly { name: string; size: number; webkitRelativePath?: string }[],
): FolderScan {
  const folders = new Set<string>();
  const list = files.map((file) => {
    const path = cleanPath(file.webkitRelativePath || file.name);
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'));
    return { path, size: file.size };
  });
  return { files: list, folders: [...folders], unreadable: 0, overLimit: false };
}
