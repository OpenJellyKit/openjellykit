import { randomBytes } from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const UNIT_BYTES = {
  B: 1,
  KB: 1000,
  KiB: 1024,
  MB: 1000 ** 2,
  MiB: 1024 ** 2,
  GB: 1000 ** 3,
  GiB: 1024 ** 3,
} as const;

export type Unit = keyof typeof UNIT_BYTES;
export type Fill = Options['fill'];

/** Written in pieces of this size: small enough to report progress, large enough to be fast. */
export const CHUNK_BYTES = 1024 * 1024;

/**
 * Largest file held in memory before it is saved. Browsers that can write a
 * file to disk as it is made (the File System Access API) go further.
 */
export const MAX_MEMORY_BYTES = 1024 ** 3;
/** Largest file written straight to disk. */
export const MAX_STREAM_BYTES = 256 * 1024 ** 3;
/** Above this, building the file in memory may be slow or fail on a phone. */
export const WARN_MEMORY_BYTES = 256 * 1024 ** 2;
/** The repeated text is capped so the field cannot hold a document. */
export const MAX_PATTERN_BYTES = 64 * 1024;

/** The exact number of bytes asked for, or a ToolError saying why it is not one. */
export function sizeInBytes(amount: number, unit: Unit): number {
  if (!Number.isFinite(amount) || amount < 0) throw new ToolError(s.badSize);
  const bytes = amount * UNIT_BYTES[unit];
  // 1.5 KB is 1,500 bytes; 0.3 B is not a size. Allow for float noise such as 0.1 * 1000.
  const rounded = Math.round(bytes);
  if (Math.abs(bytes - rounded) > 1e-6 * Math.max(1, bytes)) {
    throw new ToolError(s.notWholeBytes(formatNumber(bytes, 3)));
  }
  if (rounded > MAX_STREAM_BYTES) throw new ToolError(s.tooLarge);
  return rounded;
}

export function patternBytes(text: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === 0) throw new ToolError(s.emptyPattern);
  if (bytes.length > MAX_PATTERN_BYTES) throw new ToolError(s.patternTooLong);
  return bytes;
}

export type ChunkSource = {
  size: number;
  /** The bytes from `offset`, at most CHUNK_BYTES of them. */
  chunk(offset: number): Uint8Array<ArrayBuffer>;
};

/**
 * The content of the file, a chunk at a time, so no more than one chunk is
 * ever made at once. Repeated text continues across chunk edges exactly as if
 * the whole file had been written in one go.
 */
export function contentSource(
  size: number,
  fill: Fill,
  pattern: Uint8Array | null,
  random: (count: number) => Uint8Array<ArrayBuffer> = randomBytes,
): ChunkSource {
  const zeros = new Uint8Array(Math.min(size, CHUNK_BYTES));
  let tile: Uint8Array | null = null;
  if (fill === 'text') {
    if (!pattern || pattern.length === 0) throw new ToolError(s.emptyPattern);
    // A block of whole repeats at least one chunk long, sliced at the right phase for each chunk.
    const repeats = Math.ceil(CHUNK_BYTES / pattern.length) + 1;
    tile = new Uint8Array(repeats * pattern.length);
    for (let index = 0; index < repeats; index++) tile.set(pattern, index * pattern.length);
  }
  return {
    size,
    chunk(offset) {
      const length = Math.max(0, Math.min(CHUNK_BYTES, size - offset));
      if (fill === 'zeros') return length === zeros.length ? zeros : zeros.slice(0, length);
      if (fill === 'random') return random(length);
      const block = tile as Uint8Array;
      const phase = offset % (pattern as Uint8Array).length;
      return block.slice(phase, phase + length);
    },
  };
}

const EXTENSIONS: Record<Fill, string> = { zeros: code`bin`, random: code`bin`, text: code`txt` };

/** "random-10MiB.bin", "zeros-1500B.bin", "text-2GB.txt". */
export function defaultFileName(amount: number, unit: Unit, fill: Fill): string {
  const figure = String(Math.round(amount * 1000) / 1000).replace('.', '_');
  return code`${fill}-${figure}${unit}.${EXTENSIONS[fill]}`;
}

/** The name to save under: the person's, cleaned of path separators, or the default. */
export function fileName(requested: string, amount: number, unit: Unit, fill: Fill): string {
  const cleaned = requested.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
  return cleaned || defaultFileName(amount, unit, fill);
}

export function mimeFor(fill: Fill): string {
  return fill === 'text' ? code`text/plain` : code`application/octet-stream`;
}
