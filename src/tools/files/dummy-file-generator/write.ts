import { ToolError, abortError, isAbortError } from '@/lib/errors';
import { CHUNK_BYTES, type ChunkSource } from './logic';
import { s } from './strings';

/**
 * Writing the content out, in the browser. Two ways: as a Blob that is then
 * downloaded (every browser, held in memory), or straight into a file the
 * person picks (Chromium's File System Access API, any size).
 */

/** Chunks gathered into one Blob part, so the pieces can be released as the file grows. */
const GROUP_CHUNKS = 64;
/** Chunks between pauses that let the page paint progress and see Cancel. */
const YIELD_EVERY = 8;

type Progress = (done: number, total: number) => void;

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function buildBlob(
  source: ChunkSource,
  type: string,
  signal: AbortSignal,
  progress: Progress,
): Promise<Blob> {
  const parts: Blob[] = [];
  let group: Uint8Array<ArrayBuffer>[] = [];
  let count = 0;
  for (let offset = 0; offset < source.size; offset += CHUNK_BYTES) {
    if (signal.aborted) throw abortError();
    group.push(source.chunk(offset));
    if (group.length === GROUP_CHUNKS) {
      parts.push(new Blob(group));
      group = [];
    }
    if (++count % YIELD_EVERY === 0) {
      progress(Math.min(source.size, offset + CHUNK_BYTES), source.size);
      await pause();
    }
  }
  if (group.length > 0) parts.push(new Blob(group));
  progress(source.size, source.size);
  return new Blob(parts, { type });
}

type Writable = {
  write(data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
};
type SaveHandle = { createWritable(): Promise<Writable> };
type SavePicker = (options: { suggestedName: string }) => Promise<SaveHandle>;

function picker(): SavePicker | null {
  const candidate = (globalThis as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  return typeof candidate === 'function' ? candidate.bind(globalThis) : null;
}

/** Whether this browser can write a file to disk as it is made. */
export function canSaveToDisk(): boolean {
  return picker() !== null;
}

/**
 * Asks where to save (this must run straight from a click), then writes the
 * content chunk by chunk. Returns false when the person closed the dialog.
 */
export async function saveToDisk(
  source: ChunkSource,
  name: string,
  signal: AbortSignal,
  progress: Progress,
): Promise<boolean> {
  const showPicker = picker();
  if (!showPicker) throw new ToolError(s.diskFailed);
  let handle: SaveHandle;
  try {
    handle = await showPicker({ suggestedName: name });
  } catch (error) {
    if (isAbortError(error)) return false;
    throw new ToolError(s.diskFailed, { cause: error });
  }
  const writable = await handle.createWritable();
  try {
    let count = 0;
    for (let offset = 0; offset < source.size; offset += CHUNK_BYTES) {
      if (signal.aborted) throw abortError();
      await writable.write(source.chunk(offset));
      if (++count % YIELD_EVERY === 0)
        progress(Math.min(source.size, offset + CHUNK_BYTES), source.size);
    }
    await writable.close();
    progress(source.size, source.size);
    return true;
  } catch (error) {
    await writable.abort().catch(() => undefined);
    if (isAbortError(error)) throw error;
    throw new ToolError(s.diskFailed, { cause: error });
  }
}
