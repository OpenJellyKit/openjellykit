import { parseBytes } from '@/engines/byte-codec';
import { byteHex, formatOffset, printable } from '@/engines/hex-dump';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSegment } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Bytes read per step of a search: large enough to be quick, small enough to cancel promptly. */
export const SEARCH_CHUNK = 4 * 1024 * 1024;
export const MAX_PATTERN = 1024;
/** Bytes the value inspector needs after the cursor. */
export const INSPECT_BYTES = 8;

/** Digits in the offset column, so that every offset in the file has the same width. */
export function offsetDigits(size: number): number {
  return Math.max(8, Math.max(0, size - 1).toString(16).length);
}

export function hexOffset(offset: number, size: number): string {
  return `0x${formatOffset(offset, offsetDigits(size))}`;
}

/**
 * Reads what a person typed as a byte offset: "0x1f0" (hex), "496" (decimal),
 * "1f0" (hex, because it has a hex letter) or "-16" (from the end). Empty means 0.
 */
export function parseOffset(text: string, size: number): number {
  const raw = text.trim().replace(/[\s_]/g, '');
  if (raw === '') return 0;
  const negative = raw.startsWith('-');
  const body = negative ? raw.slice(1) : raw;
  let value: number;
  if (/^0x[0-9a-f]+$/i.test(body)) value = Number.parseInt(body.slice(2), 16);
  else if (/^[0-9]+$/.test(body)) value = Number.parseInt(body, 10);
  else if (/^[0-9a-f]+h?$/i.test(body)) value = Number.parseInt(body.replace(/h$/i, ''), 16);
  else throw new ToolError(s.badOffset(text.trim()));
  if (!Number.isSafeInteger(value)) throw new ToolError(s.badOffset(text.trim()));
  const offset = negative ? size - value : value;
  if (offset < 0 || (size > 0 && offset >= size) || (size === 0 && offset > 0)) {
    throw new ToolError(s.offsetPastEnd(text.trim(), formatNumber(size, 0)));
  }
  return offset;
}

/** The start of the page that holds `offset`. */
export function pageStartFor(offset: number, pageSize: number): number {
  return Math.floor(offset / pageSize) * pageSize;
}

/** The bytes a search looks for, from hex digits or from text (as UTF-8). */
export function parsePattern(text: string, as: Options['findAs']): Uint8Array {
  if (text.trim() === '') throw new ToolError(s.emptyPattern);
  const bytes = as === 'hex' ? parseBytes(text, 'hex') : new TextEncoder().encode(text);
  if (bytes.length === 0) throw new ToolError(s.emptyPattern);
  if (bytes.length > MAX_PATTERN) throw new ToolError(s.patternTooLong);
  return bytes;
}

function indexIn(haystack: Uint8Array, needle: Uint8Array, from: number, until: number): number {
  const first = needle[0];
  const last = Math.min(until, haystack.length - needle.length);
  outer: for (let i = Math.max(0, from); i <= last; i++) {
    if (haystack[i] !== first) continue;
    for (let j = 1; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

export type Reader = (start: number, end: number) => Promise<Uint8Array>;

async function scan(
  read: Reader,
  size: number,
  pattern: Uint8Array,
  from: number,
  to: number,
  signal: AbortSignal | undefined,
  onChunk: (bytesDone: number) => void,
  chunk: number,
): Promise<number> {
  // Chunks overlap by one byte less than the pattern, so a match across a boundary is seen.
  for (let start = from; start < to; start += chunk) {
    signal?.throwIfAborted();
    const end = Math.min(size, start + chunk + pattern.length - 1);
    const bytes = await read(start, end);
    signal?.throwIfAborted();
    const limit = Math.min(chunk, to - start) - 1;
    const hit = indexIn(bytes, pattern, 0, limit);
    if (hit >= 0) return start + hit;
    onChunk(Math.min(to, start + chunk) - from);
  }
  return -1;
}

export type FindResult = { offset: number; wrapped: boolean } | null;

/**
 * Finds the first match at or after `from`, wrapping round to the start of
 * the file if there is none. Reads the file in chunks through `read`, so
 * only one chunk is in memory at a time.
 */
export async function findNext(
  read: Reader,
  size: number,
  pattern: Uint8Array,
  from: number,
  options: {
    signal?: AbortSignal;
    progress?: (fraction: number) => void;
    chunk?: number;
  } = {},
): Promise<FindResult> {
  if (pattern.length === 0 || pattern.length > size) return null;
  const chunk = Math.max(1, options.chunk ?? SEARCH_CHUNK);
  const start = Math.min(Math.max(0, from), size);
  const report = (done: number) => options.progress?.(Math.min(1, done / size));
  const ahead = await scan(read, size, pattern, start, size, options.signal, report, chunk);
  if (ahead >= 0) return { offset: ahead, wrapped: false };
  const before = size - start;
  const wrapEnd = Math.min(size, start + pattern.length - 1);
  const behind = await scan(
    read,
    size,
    pattern,
    0,
    wrapEnd,
    options.signal,
    (d) => report(before + d),
    chunk,
  );
  return behind >= 0 ? { offset: behind, wrapped: true } : null;
}

function readUint(bytes: Uint8Array, length: number, little: boolean): bigint {
  let value = 0n;
  for (let i = 0; i < length; i++) {
    const byte = BigInt(bytes[little ? length - 1 - i : i] ?? 0);
    value = (value << 8n) | byte;
  }
  return value;
}

function signed(value: bigint, bits: number): bigint {
  const limit = 1n << BigInt(bits - 1);
  return value >= limit ? value - (1n << BigInt(bits)) : value;
}

function formatFloat(value: number): string {
  if (Number.isNaN(value)) return code`NaN`;
  if (!Number.isFinite(value)) return value > 0 ? '+∞' : '−∞';
  if (Object.is(value, -0)) return '-0';
  return String(value);
}

function utf8At(bytes: Uint8Array): string {
  const lead = bytes[0] ?? 0;
  const length =
    lead < 0x80
      ? 1
      : lead >= 0xf0 && lead < 0xf8
        ? 4
        : lead >= 0xe0
          ? 3
          : lead >= 0xc2 && lead < 0xe0
            ? 2
            : 0;
  if (length === 0 || bytes.length < length) return s.notUtf8;
  try {
    const char = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
    const code = char.codePointAt(0) ?? 0;
    const label = `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
    if (code < 0x20 || code === 0x7f) return s.controlChar(label);
    return `${char} (${label})`;
  } catch {
    return s.notUtf8;
  }
}

/** The values the bytes at the cursor stand for, read as each common type. */
export function inspectValues(bytes: Uint8Array, little: boolean): ReadoutRow[] {
  const row = (label: string, need: number, value: () => string): ReadoutRow => ({
    label,
    value: bytes.length >= need ? value() : s.notEnoughBytes,
    mono: true,
    copy: bytes.length >= need,
  });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return [
    row(s.uint8, 1, () => String(bytes[0])),
    row(s.int8, 1, () => String(view.getInt8(0))),
    row(s.uint16, 2, () => String(view.getUint16(0, little))),
    row(s.int16, 2, () => String(view.getInt16(0, little))),
    row(s.uint32, 4, () => String(view.getUint32(0, little))),
    row(s.int32, 4, () => String(view.getInt32(0, little))),
    row(s.uint64, 8, () => readUint(bytes, 8, little).toString()),
    row(s.int64, 8, () => signed(readUint(bytes, 8, little), 64).toString()),
    row(s.float32, 4, () => formatFloat(view.getFloat32(0, little))),
    row(s.float64, 8, () => formatFloat(view.getFloat64(0, little))),
    row(s.binary, 1, () => (bytes[0] ?? 0).toString(2).padStart(8, '0')),
    { label: s.utf8, value: bytes.length > 0 ? utf8At(bytes.subarray(0, 4)) : s.notEnoughBytes },
  ];
}

/**
 * The page as hex-dump lines, with the selected bytes marked so they stand
 * out in both the hex and the text column.
 */
export function dumpSegments(
  bytes: Uint8Array,
  start: number,
  size: number,
  columns: number,
  selection: { from: number; length: number },
): ReadoutSegment[] {
  const digits = offsetDigits(size);
  const segments: ReadoutSegment[] = [];
  let plain = '';
  const push = (text: string, hit: boolean) => {
    if (!hit) {
      plain += text;
      return;
    }
    if (plain) segments.push({ text: plain });
    plain = '';
    segments.push({ text, tone: 'hit' });
  };
  const selected = (offset: number) =>
    offset >= selection.from && offset < selection.from + selection.length;

  for (let row = 0; row < bytes.length; row += columns) {
    const count = Math.min(columns, bytes.length - row);
    push(`${formatOffset(start + row, digits)}  `, false);
    for (let i = 0; i < columns; i++) {
      const gap = i === 0 ? '' : i === 8 ? '  ' : ' ';
      push(gap, false);
      if (i < count) push(byteHex(bytes[row + i] ?? 0), selected(start + row + i));
      else push('  ', false);
    }
    push('  ', false);
    for (let i = 0; i < count; i++) {
      push(printable(bytes[row + i] ?? 0), selected(start + row + i));
    }
    push('\n', false);
  }
  if (plain) segments.push({ text: plain.replace(/\n$/, '') });
  return segments;
}

export type PageRequest = {
  /** Bytes from `start`: at least one page, plus what the value inspector needs past the cursor. */
  bytes: Uint8Array;
  start: number;
  size: number;
  cursor: number;
  selectionLength: number;
  options: Options;
};

/** Where to read for a page, given the cursor. */
export function pageRange(cursor: number, size: number, pageSize: number) {
  const start = pageStartFor(cursor, pageSize);
  return { start, end: Math.min(size, Math.max(start + pageSize, cursor + INSPECT_BYTES)) };
}

/** The readout for one page: the dump with the selection marked, and the values at the cursor. */
export function pageReadout({
  bytes,
  start,
  size,
  cursor,
  selectionLength,
  options,
}: PageRequest): Readout {
  if (size === 0) return { summary: { tone: 'neutral', text: s.emptyFile }, sections: [] };
  const pageSize = Number(options.pageSize);
  const columns = Number(options.columns);
  const page = bytes.subarray(0, Math.min(pageSize, size - start));
  const last = start + page.length - 1;
  const atCursor = bytes.subarray(cursor - start, cursor - start + INSPECT_BYTES);
  return {
    summary: {
      tone: 'info',
      text: s.pageSummary(hexOffset(start, size), hexOffset(last, size), formatBytes(size)),
    },
    sections: [
      {
        kind: 'segments',
        title: s.dump(hexOffset(start, size)),
        segments: dumpSegments(page, start, size, columns, {
          from: cursor,
          length: Math.max(1, selectionLength),
        }),
      },
      {
        kind: 'rows',
        title: s.dataAt(hexOffset(cursor, size)),
        rows: inspectValues(atCursor, options.endian === 'little'),
      },
    ],
  };
}
