import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { throwIfAborted, ToolError } from '@/lib/errors';
import type { CompareOptions, FileComparison } from './readout';
import { s } from './strings';

export {
  comparisonReadout,
  hexBytes,
  hexOffset,
  type CompareOptions,
  type FileComparison,
} from './readout';

export const CHUNK_BYTES = 4 * 1024 * 1024;
/** Bytes shown either side of the first difference. */
export const CONTEXT_BYTES = 8;

export type ByteDiff = { first: number; count: number };

/** Compares two byte runs over the length they share. `first` is -1 when they agree. */
export function diffBytes(a: Uint8Array, b: Uint8Array): ByteDiff {
  const length = Math.min(a.length, b.length);
  let first = -1;
  let count = 0;
  for (let index = 0; index < length; index++) {
    if (a[index] !== b[index]) {
      if (first < 0) first = index;
      count++;
    }
  }
  return { first, count };
}

type Bytes = Uint8Array<ArrayBuffer>;

async function readRange(file: Blob, start: number, end: number): Promise<Bytes> {
  if (start >= file.size) return new Uint8Array(0);
  try {
    return new Uint8Array(await file.slice(start, Math.min(end, file.size)).arrayBuffer());
  } catch (cause) {
    throw new ToolError(s.couldNotRead, { cause });
  }
}

/**
 * Reads both files side by side, one chunk at a time, so neither is ever held
 * in memory whole. Every byte is compared directly: the digests are a report,
 * not the test, so a hash collision could never make two files look the same.
 */
export async function compareFiles(
  a: Blob,
  b: Blob,
  options: CompareOptions,
  onProgress?: (fraction: number) => void | Promise<void>,
  signal?: AbortSignal,
  chunkBytes = CHUNK_BYTES,
): Promise<FileComparison> {
  const hashA = options.hashes ? sha256.create() : null;
  const hashB = options.hashes ? sha256.create() : null;
  const longest = Math.max(a.size, b.size);
  const shared = Math.min(a.size, b.size);
  let firstDifference: number | null = null;
  let differingBytes = 0;

  // Without digests, reading past the first difference only counts bytes;
  // that count is still worth having, so the whole of both files is read.
  for (let offset = 0; offset < longest; offset += chunkBytes) {
    throwIfAborted(signal);
    const [chunkA, chunkB] = await Promise.all([
      readRange(a, offset, offset + chunkBytes),
      readRange(b, offset, offset + chunkBytes),
    ]);
    hashA?.update(chunkA);
    hashB?.update(chunkB);
    const diff = diffBytes(chunkA, chunkB);
    if (diff.first >= 0 && firstDifference === null) firstDifference = offset + diff.first;
    differingBytes += diff.count;
    await onProgress?.(Math.min(1, (offset + chunkBytes) / longest));
  }
  if (firstDifference === null && a.size !== b.size) firstDifference = shared;

  let contextStart = 0;
  let contextA: Bytes = new Uint8Array(0);
  let contextB: Bytes = new Uint8Array(0);
  if (firstDifference !== null) {
    contextStart = Math.max(0, firstDifference - CONTEXT_BYTES);
    const end = firstDifference + CONTEXT_BYTES + 1;
    [contextA, contextB] = await Promise.all([
      readRange(a, contextStart, end),
      readRange(b, contextStart, end),
    ]);
  }

  return {
    sizeA: a.size,
    sizeB: b.size,
    identical: firstDifference === null,
    firstDifference,
    differingBytes,
    contextStart,
    contextA,
    contextB,
    sha256A: hashA ? bytesToHex(hashA.digest()) : null,
    sha256B: hashB ? bytesToHex(hashB.digest()) : null,
  };
}
