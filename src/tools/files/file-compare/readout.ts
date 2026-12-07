import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { s } from './strings';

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
