/**
 * Turns what a drop or a folder picker delivers into a flat list of files,
 * each with the path it had inside the folder.
 *
 * A dropped folder arrives as a tree of entries that has to be walked; a
 * picked folder arrives as files that already know their path. Either way the
 * clutter operating systems leave in folders is skipped and counted, and the
 * walk stops at a fixed number of files and a fixed depth, so a drop of a
 * whole disk cannot hang the page. Nothing is read from any file here.
 */

/** The part of the browser's FileSystemEntry this needs, so tests can supply a tree. */
export type EntryLike = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (resolve: (file: File) => void, reject: (error: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      resolve: (entries: EntryLike[]) => void,
      reject: (error: unknown) => void,
    ) => void;
  };
};

export type TreeItem = { file: File; relativePath?: string };

export type TreeResult = {
  items: TreeItem[];
  /** Operating-system clutter that was left out. */
  system: number;
  /** True when the walk stopped at the limit and there was more. */
  truncated: boolean;
  /** True when at least one folder was among what was given. */
  fromFolder: boolean;
};

export const MAX_SET_FILES = 2000;
export const MAX_FOLDER_DEPTH = 20;

const SYSTEM_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

/** Files that operating systems scatter in folders and nobody means to include. */
export function isSystemFile(path: string): boolean {
  const parts = path.split('/');
  const name = (parts[parts.length - 1] ?? '').toLowerCase();
  return SYSTEM_NAMES.has(name) || name.startsWith('._') || parts.includes('__MACOSX');
}

function fileOf(entry: EntryLike): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.file) resolve(null);
    // A file that vanished or cannot be opened is left out; the rest go on.
    else entry.file(resolve, () => resolve(null));
  });
}

/** One directory's children. A browser hands them over in batches until an empty one. */
async function childrenOf(entry: EntryLike): Promise<EntryLike[]> {
  const reader = entry.createReader?.();
  if (!reader) return [];
  const all: EntryLike[] = [];
  for (;;) {
    const batch = await new Promise<EntryLike[]>((resolve) => {
      reader.readEntries(resolve, () => resolve([]));
    });
    if (batch.length === 0) return all;
    all.push(...batch);
    // Enough to know the limit has been passed; no need to list a million names.
    if (all.length > MAX_SET_FILES) return all;
  }
}

/**
 * Walks dropped entries. `files` is the drop's plain file list, used as is
 * when the browser gave no entries (or none that can be read).
 */
export async function readDropped(
  entries: readonly (EntryLike | null)[],
  files: readonly File[],
  limits: { maxFiles?: number; maxDepth?: number } = {},
): Promise<TreeResult> {
  const maxFiles = limits.maxFiles ?? MAX_SET_FILES;
  const maxDepth = limits.maxDepth ?? MAX_FOLDER_DEPTH;
  const usable = entries.filter((entry): entry is EntryLike => entry !== null);
  const result: TreeResult = { items: [], system: 0, truncated: false, fromFolder: false };

  if (usable.length === 0 || !usable.some((entry) => entry.isDirectory)) {
    return fromFiles(files, maxFiles);
  }
  result.fromFolder = true;

  // Breadth first, in the order given, so the limit keeps the shallowest files.
  const queue: { entry: EntryLike; path: string; depth: number }[] = usable.map((entry) => ({
    entry,
    path: entry.name,
    depth: 0,
  }));
  while (queue.length > 0) {
    const next = queue.shift();
    if (!next) break;
    const { entry, path, depth } = next;
    if (isSystemFile(path)) {
      if (entry.isFile) result.system += 1;
      continue;
    }
    if (entry.isFile) {
      if (result.items.length >= maxFiles) {
        result.truncated = true;
        break;
      }
      const file = await fileOf(entry);
      // A file dropped on its own has no folder to be relative to.
      if (file) result.items.push(depth === 0 ? { file } : { file, relativePath: path });
    } else if (entry.isDirectory) {
      if (depth >= maxDepth) {
        result.truncated = true;
        continue;
      }
      for (const child of await childrenOf(entry)) {
        queue.push({ entry: child, path: `${path}/${child.name}`, depth: depth + 1 });
      }
    }
  }
  return result;
}

/** A plain list of files: from a picker, a paste, or a folder picker (which sets each file's path). */
export function fromFiles(files: readonly File[], maxFiles = MAX_SET_FILES): TreeResult {
  const result: TreeResult = { items: [], system: 0, truncated: false, fromFolder: false };
  for (const file of files) {
    const relativePath = file.webkitRelativePath || undefined;
    if (relativePath) result.fromFolder = true;
    if (isSystemFile(relativePath ?? file.name)) {
      result.system += 1;
      continue;
    }
    if (result.items.length >= maxFiles) {
      result.truncated = true;
      break;
    }
    result.items.push(relativePath ? { file, relativePath } : { file });
  }
  return result;
}

const GENERIC_PASTE_NAME = /^image\.(png|jpe?g|gif|webp|bmp|tiff?)$/i;

/**
 * A pasted screenshot arrives named "image.png" every time. Gives it a name
 * that says what and when, in local time, so two pastes do not collide. The
 * bytes are not copied: the new File wraps the old one.
 */
export function namePasted(file: File, now: Date = new Date()): File {
  if (!GENERIC_PASTE_NAME.test(file.name)) return file;
  const two = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
  const extension = file.name.slice(file.name.lastIndexOf('.'));
  return new File([file], `pasted-image-${stamp}${extension.toLowerCase()}`, {
    type: file.type,
    lastModified: file.lastModified,
  });
}
