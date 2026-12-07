/** Saving results to disk. Everything is a local Blob; nothing is uploaded. */
import { fileNameOf, type OutputFile, uniqueNames } from './files';
import { code } from './strings';

/** Triggers a browser download for a Blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Give the browser a moment to start reading before the URL is released.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function downloadText(text: string, filename: string, type = 'text/plain'): void {
  downloadBlob(new Blob([text], { type: `${type};charset=utf-8` }), filename);
}

/** Saves one output. A name with folders ("docs/a.pdf") is saved under its last segment. */
export function downloadFile(file: OutputFile): void {
  downloadBlob(file.blob, fileNameOf(file.name));
}

const YIELD_BYTES = 4 * 1024 * 1024;

function yieldTurn(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Packs files into one zip Blob sequentially without spawning Web Workers or
 * holding every input buffer in memory at once. Already-compressed formats are
 * stored rather than deflated again, which keeps large media batches fast.
 */
export async function zipFiles(
  files: OutputFile[],
  options: { signal?: AbortSignal } = {},
): Promise<Blob> {
  options.signal?.throwIfAborted();
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate');
  options.signal?.throwIfAborted();
  const names = uniqueNames(files.map((file) => file.name));
  const chunks: BlobPart[] = [];
  let failure: Error | null = null;
  const archive = new Zip((error, data) => {
    if (error) {
      failure ??= error;
      return;
    }
    if (data.byteLength > 0) chunks.push(data as Uint8Array<ArrayBuffer>);
  });

  let bytesSinceYield = 0;
  for (const [index, file] of files.entries()) {
    options.signal?.throwIfAborted();
    if (index > 0) {
      bytesSinceYield = 0;
      await yieldTurn();
      options.signal?.throwIfAborted();
    }
    const name = names[index] ?? file.name;
    const entry = isCompressed(name)
      ? new ZipPassThrough(name)
      : new ZipDeflate(name, { level: 6 });
    archive.add(entry);
    if (failure) throw failure;

    if (typeof file.blob.stream === 'function') {
      const reader = file.blob.stream().getReader();
      let finished = false;
      try {
        for (;;) {
          options.signal?.throwIfAborted();
          const { done, value } = await reader.read();
          if (done) {
            finished = true;
            break;
          }
          options.signal?.throwIfAborted();
          if (value && value.byteLength > 0) {
            entry.push(value, false);
            if (failure) throw failure;
            bytesSinceYield += value.byteLength;
            if (bytesSinceYield >= YIELD_BYTES) {
              bytesSinceYield = 0;
              await yieldTurn();
              options.signal?.throwIfAborted();
            }
          }
        }
      } finally {
        if (!finished) await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      entry.push(new Uint8Array(0), true);
      if (failure) throw failure;
    } else {
      const bytes = new Uint8Array(await file.blob.arrayBuffer());
      options.signal?.throwIfAborted();
      entry.push(bytes, true);
      if (failure) throw failure;
    }
  }

  options.signal?.throwIfAborted();
  archive.end();
  if (failure) throw failure;
  return new Blob(chunks, { type: 'application/zip' });
}

export async function downloadZip(files: OutputFile[], zipName: string): Promise<void> {
  downloadBlob(await zipFiles(files), zipName.endsWith('.zip') ? zipName : `${zipName}.zip`);
}

/** Past this many, "save each file" would bury the person in save prompts. */
export const MAX_SEPARATE_DOWNLOADS = 10;

/**
 * Saves several files one after another, as separate downloads. Browsers drop
 * downloads started in the same instant, so each waits a moment for the one
 * before it. Resolves to how many were started.
 */
export async function downloadEach(
  files: readonly OutputFile[],
  options: { gapMs?: number; signal?: AbortSignal } = {},
): Promise<number> {
  const names = uniqueNames(files.map((file) => fileNameOf(file.name)));
  let started = 0;
  for (const [index, file] of files.entries()) {
    if (options.signal?.aborted) break;
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, options.gapMs ?? 300));
    downloadBlob(file.blob, names[index] ?? fileNameOf(file.name));
    started += 1;
  }
  return started;
}

type SaveFileHandle = {
  createWritable: () => Promise<{
    write: (data: Blob) => Promise<void>;
    close: () => Promise<void>;
    abort?: () => Promise<void>;
  }>;
};
type SavePicker = (options: { suggestedName: string }) => Promise<SaveFileHandle>;

function savePicker(): SavePicker | null {
  if (typeof window === 'undefined') return null;
  const picker = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  return typeof picker === 'function' ? picker.bind(window) : null;
}

/** Whether this browser has a "save as" dialog a page can open (Chromium on desktop). */
export function canSaveAs(): boolean {
  return savePicker() !== null;
}

/**
 * Lets the person choose where a file goes and what it is called, then writes
 * it there. The dialog opens first and the file is made afterwards, because
 * the browser only opens it straight after a click. Never throws: closing the
 * dialog is `cancelled`, anything else that goes wrong is `failed`.
 */
export async function saveAs(
  filename: string,
  content: Blob | (() => Blob | Promise<Blob>),
): Promise<'saved' | 'cancelled' | 'failed' | 'unsupported'> {
  const picker = savePicker();
  if (!picker) return 'unsupported';
  let handle: SaveFileHandle;
  try {
    handle = await picker({ suggestedName: fileNameOf(filename) });
  } catch (error) {
    // Read by name: a DOMException is not always an Error to `instanceof`.
    const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
    return name === 'AbortError' ? 'cancelled' : 'failed';
  }
  try {
    const blob = typeof content === 'function' ? await content() : content;
    const writable = await handle.createWritable();
    try {
      await writable.write(blob);
      await writable.close();
    } catch (error) {
      await writable.abort?.().catch(() => undefined);
      throw error;
    }
    return 'saved';
  } catch (error) {
    const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
    return name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/**
 * Lets a file be dragged out of the page to the desktop or into another app.
 * Call it from `dragstart`; call what it returns from `dragend`. Only Chromium
 * on desktop acts on this; elsewhere the drag carries nothing and nothing is
 * lost. The address it sets points at memory in this tab, not at a server.
 */
export function setDragDownload(
  transfer: Pick<DataTransfer, 'setData'> | null,
  blob: Blob,
  filename: string,
): () => void {
  if (!transfer) return () => undefined;
  const url = URL.createObjectURL(blob);
  // The format is "type:name:address", so a colon in the name would cut it short.
  const name = fileNameOf(filename).replaceAll(':', '-');
  try {
    transfer.setData(
      code`DownloadURL`,
      code`${blob.type || 'application/octet-stream'}:${name}:${url}`,
    );
  } catch {
    // A browser that refuses the format: the drag simply carries nothing.
  }
  return () => URL.revokeObjectURL(url);
}

const COMPRESSED =
  /\.(?:zip|gz|7z|rar|png|jpe?g|webp|avif|gif|mp3|m4a|aac|ogg|opus|flac|mp4|m4v|mov|webm|mkv|pdf|docx|xlsx|pptx|woff2?)$/i;

function isCompressed(name: string): boolean {
  return COMPRESSED.test(name);
}
