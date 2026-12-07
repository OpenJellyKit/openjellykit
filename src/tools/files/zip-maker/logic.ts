import { throwIfAborted, ToolError } from '@/lib/errors';
import { readBytes, uniqueNames } from '@/lib/files';
import { s } from './strings';

export type ZipLevel = 'store' | 'normal' | 'max';
export type ZipEntry = { name: string; data: Uint8Array };

const LEVELS: Record<ZipLevel, 0 | 6 | 9> = { store: 0, normal: 6, max: 9 };
const DEFLATE_CHUNK_BYTES = 256 * 1024;
const STORE_CHUNK_BYTES = 4 * 1024 * 1024;

const ALREADY_COMPRESSED =
  /\.(?:zip|gz|bz2|xz|7z|rar|png|jpe?g|webp|avif|heic|gif|mp3|m4a|aac|ogg|opus|flac|mp4|m4v|mov|webm|mkv|pdf|docx|xlsx|pptx|epub|woff2?)$/i;

/** Whether deflating a file with this name is likely to be wasted effort. */
export function isAlreadyCompressed(name: string): boolean {
  return ALREADY_COMPRESSED.test(name);
}

/** Turns whatever was typed into a safe archive file name ending in .zip. */
export function archiveFileName(input: string): string {
  const cleaned = input
    .trim()
    .replace(/\.zip$/i, '')
    // Characters that are illegal in file names on at least one major system.
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .slice(0, 120);
  return `${cleaned || 'archive'}.zip`;
}

/**
 * Sanitises a ZIP entry path so it cannot traverse outside the extraction
 * directory, carry drive prefixes or control characters, or use "__proto__"
 * as an entry or segment name.
 */
export function sanitizeEntryName(name: string): string {
  const normalized = name.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replace(/\\/g, '/');
  const segments: string[] = [];
  for (let part of normalized.split('/')) {
    if (segments.length === 0) part = part.replace(/^[a-zA-Z]:+/, '');
    if (!part || part === '.' || part === '..') continue;
    segments.push(part === '__proto__' ? '__proto__ (renamed)' : part);
  }
  return segments.length > 0 ? segments.join('/') : 'file';
}

function yieldTurn(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function zipFailure(error: Error): ToolError {
  return new ToolError(s.theArchiveCouldNotBe, {
    detail: error.message,
    cause: error,
  });
}

async function pushBytesChunked(
  target: { push(chunk: Uint8Array, final?: boolean): void },
  data: Uint8Array,
  step: number,
  signal: AbortSignal | undefined,
  checkFailure: () => void,
): Promise<void> {
  if (data.byteLength === 0) {
    target.push(new Uint8Array(0), true);
    checkFailure();
    return;
  }
  for (let offset = 0; offset < data.byteLength; offset += step) {
    if (offset > 0) {
      await yieldTurn();
      throwIfAborted(signal);
    }
    const end = Math.min(offset + step, data.byteLength);
    target.push(data.subarray(offset, end), end >= data.byteLength);
    checkFailure();
  }
}

/**
 * Builds a zip archive sequentially using streaming ZipDeflate/ZipPassThrough so
 * fflate never spawns inline blob: Workers. Duplicate names are numbered rather
 * than overwritten.
 */
export async function createZip(
  entries: readonly ZipEntry[],
  level: ZipLevel = 'normal',
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  if (entries.length === 0) throw new ToolError(s.addAtLeastOneFile);
  throwIfAborted(signal);
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate');
  // The signal may have fired while the library was loading.
  throwIfAborted(signal);

  const names = uniqueNames(entries.map((entry) => sanitizeEntryName(entry.name)));
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  let failure: Error | null = null;
  const checkFailure = () => {
    if (failure) throw zipFailure(failure);
  };

  const archive = new Zip((error, data) => {
    if (error) {
      failure ??= error;
      return;
    }
    if (data.byteLength > 0) {
      chunks.push(data);
      totalLength += data.byteLength;
    }
  });

  for (const [index, entry] of entries.entries()) {
    throwIfAborted(signal);
    if (index > 0) {
      await yieldTurn();
      throwIfAborted(signal);
    }
    const name = names[index] ?? sanitizeEntryName(entry.name);
    const store = level === 'store' || isAlreadyCompressed(name);
    const zipEntry = store
      ? new ZipPassThrough(name)
      : new ZipDeflate(name, { level: LEVELS[level] });
    archive.add(zipEntry);
    checkFailure();

    const step = store ? STORE_CHUNK_BYTES : DEFLATE_CHUNK_BYTES;
    await pushBytesChunked(zipEntry, entry.data, step, signal, checkFailure);
  }

  throwIfAborted(signal);
  archive.end();
  checkFailure();

  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Streams browser File inputs directly into a zip Blob one file at a time without
 * spawning inline blob: Workers or holding every uncompressed input buffer in memory.
 */
export async function createZipFromFiles(
  files: readonly File[],
  level: ZipLevel = 'normal',
  options: {
    signal?: AbortSignal;
    onProgress?: (fraction: number, label: string) => void;
  } = {},
): Promise<Blob> {
  const { signal, onProgress } = options;
  if (files.length === 0) throw new ToolError(s.addAtLeastOneFile);
  throwIfAborted(signal);
  const { Zip, ZipDeflate, ZipPassThrough } = await import('fflate');
  throwIfAborted(signal);

  const names = uniqueNames(files.map((file) => sanitizeEntryName(file.name)));
  const chunks: BlobPart[] = [];
  let failure: Error | null = null;
  const checkFailure = () => {
    if (failure) throw zipFailure(failure);
  };

  const archive = new Zip((error, data) => {
    if (error) {
      failure ??= error;
      return;
    }
    if (data.byteLength > 0) chunks.push(data as Uint8Array<ArrayBuffer>);
  });

  for (const [index, file] of files.entries()) {
    throwIfAborted(signal);
    if (index > 0) {
      await yieldTurn();
      throwIfAborted(signal);
    }
    onProgress?.(index / (files.length + 1), s.reading(file.name));

    const name = names[index] ?? sanitizeEntryName(file.name);
    const store = level === 'store' || isAlreadyCompressed(name);
    const zipEntry = store
      ? new ZipPassThrough(name)
      : new ZipDeflate(name, { level: LEVELS[level] });
    archive.add(zipEntry);
    checkFailure();

    const step = store ? STORE_CHUNK_BYTES : DEFLATE_CHUNK_BYTES;
    if (typeof file.stream === 'function') {
      const reader = file.stream().getReader();
      let finished = false;
      let bytesSinceYield = 0;
      try {
        for (;;) {
          throwIfAborted(signal);
          const { done, value } = await reader.read();
          if (done) {
            finished = true;
            break;
          }
          throwIfAborted(signal);
          if (value && value.byteLength > 0) {
            for (let offset = 0; offset < value.byteLength; offset += step) {
              if (bytesSinceYield >= step) {
                bytesSinceYield = 0;
                await yieldTurn();
                throwIfAborted(signal);
              }
              const end = Math.min(offset + step, value.byteLength);
              zipEntry.push(value.subarray(offset, end), false);
              checkFailure();
              bytesSinceYield += end - offset;
            }
          }
        }
      } finally {
        if (!finished) await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      zipEntry.push(new Uint8Array(0), true);
      checkFailure();
    } else {
      const bytes = await readBytes(file);
      throwIfAborted(signal);
      await pushBytesChunked(zipEntry, bytes, step, signal, checkFailure);
    }
  }

  throwIfAborted(signal);
  onProgress?.(files.length / (files.length + 1), s.compressing);
  archive.end();
  checkFailure();
  return new Blob(chunks, { type: 'application/zip' });
}
