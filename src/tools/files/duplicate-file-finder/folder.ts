/*
 * Reading a dropped folder. Browsers hand a dropped folder to the page only as
 * a directory entry, which has to be walked; `dataTransfer.files` holds a
 * useless placeholder for it. The entry API exists in all three engines.
 */

export type PickedFile = { file: File; path: string };

/** Stops a walk of a huge tree long before it could freeze the page. */
export const MAX_WALK = 50_000;

/** Directory entries in a drop, taken synchronously: they vanish once the event ends. */
export function droppedDirectories(data: DataTransfer | null): FileSystemEntry[] | null {
  if (!data?.items) return null;
  const entries: FileSystemEntry[] = [];
  let folder = false;
  for (const item of data.items) {
    if (item.kind !== 'file' || typeof item.webkitGetAsEntry !== 'function') continue;
    const entry = item.webkitGetAsEntry();
    if (!entry) continue;
    if (entry.isDirectory) folder = true;
    entries.push(entry);
  }
  return folder ? entries : null;
}

function readBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

/** Every file under the entries, with its path from the dropped item down. */
export async function walkEntries(
  entries: readonly FileSystemEntry[],
  signal?: AbortSignal,
): Promise<PickedFile[]> {
  const found: PickedFile[] = [];
  const stack = [...entries];
  while (stack.length && found.length < MAX_WALK) {
    signal?.throwIfAborted();
    const entry = stack.pop();
    if (!entry) break;
    if (entry.isFile) {
      const file = await fileOf(entry as FileSystemFileEntry);
      signal?.throwIfAborted();
      found.push({
        file,
        path: entry.fullPath.replace(/^\//, ''),
      });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries returns a directory in batches and an empty batch at the end.
      for (let batch = await readBatch(reader); batch.length; batch = await readBatch(reader)) {
        signal?.throwIfAborted();
        stack.push(...batch);
      }
    }
  }
  return found;
}

/** Whether this browser offers a folder picker on a file input. */
export function canPickFolders(): boolean {
  return typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input');
}
