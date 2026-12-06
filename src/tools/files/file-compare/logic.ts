import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { throwIfAborted, ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { s } from './strings';

export const CHUNK_BYTES = 4 * 1024 * 1024;
/** Bytes shown either side of the first difference. */
export const CONTEXT_BYTES = 8;

export type CompareOptions = { hashes: boolean };

export type FileComparison = {
  sizeA: number;
  sizeB: number;
  identical: boolean;
  /** Offset of the first byte that differs, or that only one file has; null when identical. */
  firstDifference: number | null;
  /** Bytes that differ among the offsets both files have. */
  differingBytes: number;
  /** Up to CONTEXT_BYTES before and after the first difference, from each file. */
  contextStart: number;
  contextA: Uint8Array;
  contextB: Uint8Array;
  /** Hex SHA-256 digests, when asked for. */
  sha256A: string | null;
  sha256B: string | null;
};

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

/** "0x0000_1a2f" style offset, padded to eight digits. */
export function hexOffset(offset: number): string {
  return `0x${offset.toString(16).padStart(8, '0')}`;
}

/**
 * Bytes as hex pairs, with the byte at `mark` (an index into `bytes`) set
 * in brackets so the difference is visible without color.
 */
export function hexBytes(bytes: Uint8Array, mark: number): string {
  return Array.from(bytes, (byte, index) => {
    const pair = byte.toString(16).padStart(2, '0');
    return index === mark ? `[${pair}]` : pair;
  }).join(' ');
}

export function comparisonReadout(
  result: FileComparison,
  names: { a: string; b: string },
): Readout {
  const sizes: ReadoutRow[] = [
    { label: s.sizeOf(names.a), value: s.bytes(formatBytes(result.sizeA), result.sizeA) },
    { label: s.sizeOf(names.b), value: s.bytes(formatBytes(result.sizeB), result.sizeB) },
  ];
  const hashes: ReadoutRow[] =
    result.sha256A && result.sha256B
      ? [
          { label: s.hashOf(names.a), value: result.sha256A, mono: true, copy: true },
          { label: s.hashOf(names.b), value: result.sha256B, mono: true, copy: true },
        ]
      : [];

  if (result.identical) {
    return {
      summary: { tone: 'ok', text: s.identical },
      sections: [{ kind: 'rows', rows: [...sizes, ...hashes] }],
    };
  }

  const offset = result.firstDifference ?? 0;
  const mark = offset - result.contextStart;
  const sameSize = result.sizeA === result.sizeB;
  const prefix = !sameSize && result.differingBytes === 0;
  return {
    summary: {
      tone: 'warn',
      text: prefix ? s.oneIsPrefix(formatNumber(offset, 0)) : s.different(formatNumber(offset, 0)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.firstDifference,
            value: formatNumber(offset, 0),
            hint: hexOffset(offset),
          },
          {
            label: s.differingBytes,
            value: formatNumber(result.differingBytes, 0),
            hint: sameSize ? s.ofTheSameLength : s.inTheSharedPart,
          },
          {
            label: s.sizeDifference,
            value: formatNumber(Math.abs(result.sizeA - result.sizeB), 0),
            hint: s.bytesUnit,
          },
        ],
      },
      {
        kind: 'rows',
        title: s.aroundFirstDifference(hexOffset(result.contextStart)),
        rows: [
          {
            label: names.a,
            value: result.contextA.length ? hexBytes(result.contextA, mark) : s.endOfFile,
            mono: true,
          },
          {
            label: names.b,
            value: result.contextB.length ? hexBytes(result.contextB, mark) : s.endOfFile,
            mono: true,
          },
        ],
      },
      { kind: 'note', tone: 'info', text: s.bracketNote },
      { kind: 'rows', rows: [...sizes, ...hashes] },
    ],
  };
}
