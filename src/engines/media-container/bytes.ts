/**
 * Byte access for the readers. Every read is bounds-checked: past the end of the data a read
 * gives null (or 0 for the plain integer helpers used after an explicit length check), never an
 * exception and never a value made up from beyond the buffer.
 */

/** Reads `length` bytes at `offset`. May return fewer at the end of the file, never more. */
export type ReadBytes = (offset: number, length: number) => Promise<Uint8Array>;

/** A file, or anything else that can hand out byte ranges, plus its total size in bytes. */
export type ByteSource = { size: number; read: ReadBytes };

/** A source over a Blob or File: only the ranges asked for are ever read into memory. */
export function blobSource(blob: Blob): ByteSource {
  return {
    size: blob.size,
    read: async (offset, length) => {
      const start = Math.max(0, Math.min(offset, blob.size));
      const end = Math.max(start, Math.min(offset + length, blob.size));
      return new Uint8Array(await blob.slice(start, end).arrayBuffer());
    },
  };
}

/** A source over bytes already in memory (tests, small files). */
export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read: async (offset, length) => {
      const start = Math.max(0, Math.min(offset, bytes.length));
      const end = Math.max(start, Math.min(offset + length, bytes.length));
      return bytes.subarray(start, end);
    },
  };
}

export const TWO_32 = 4294967296;

export function u8(b: Uint8Array, at: number): number {
  return b[at] ?? 0;
}

export function u16(b: Uint8Array, at: number): number {
  return ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
}

export function i16(b: Uint8Array, at: number): number {
  const v = u16(b, at);
  return v >= 0x8000 ? v - 0x10000 : v;
}

export function u24(b: Uint8Array, at: number): number {
  return ((b[at] ?? 0) << 16) | ((b[at + 1] ?? 0) << 8) | (b[at + 2] ?? 0);
}

export function u32(b: Uint8Array, at: number): number {
  return (
    (b[at] ?? 0) * 0x1000000 +
    (((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0))
  );
}

export function i32(b: Uint8Array, at: number): number {
  const v = u32(b, at);
  return v >= 0x80000000 ? v - TWO_32 : v;
}

/** An unsigned 64-bit value as a Number. Exact up to 2^53; larger values come back as Infinity. */
export function u64(b: Uint8Array, at: number): number {
  const high = u32(b, at);
  if (high >= 0x200000) return Infinity;
  return high * TWO_32 + u32(b, at + 4);
}

/** 16.16 fixed point, signed (the matrix in a track header) or not (sizes, rates). */
export function fixed16(b: Uint8Array, at: number, signed = false): number {
  return (signed ? i32(b, at) : u32(b, at)) / 65536;
}

export function fourcc(b: Uint8Array, at: number): string {
  let out = '';
  for (let i = 0; i < 4; i++) out += String.fromCharCode(b[at + i] ?? 0);
  return out;
}

/** Big-endian unsigned integer of 1 to 8 bytes (EBML). Above 2^53 the result is Infinity. */
export function uintN(b: Uint8Array, at: number, length: number): number {
  let value = 0;
  for (let i = 0; i < length; i++) {
    value = value * 256 + (b[at + i] ?? 0);
  }
  return value > Number.MAX_SAFE_INTEGER ? Infinity : value;
}

/** Big-endian signed integer of 1 to 8 bytes, as a float (exact to 2^53). */
export function intN(b: Uint8Array, at: number, length: number): number {
  if (length === 0) return 0;
  const negative = ((b[at] ?? 0) & 0x80) !== 0;
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + (b[at + i] ?? 0);
  return negative ? value - 2 ** (8 * length) : value;
}

/** IEEE float of 4 or 8 bytes, big-endian; anything else is not a float. */
export function floatN(b: Uint8Array, at: number, length: number): number | null {
  if (at + length > b.length) return null;
  const view = new DataView(b.buffer, b.byteOffset + at, length);
  if (length === 4) return view.getFloat32(0);
  if (length === 8) return view.getFloat64(0);
  return null;
}

const utf8 = new TextDecoder('utf-8');
const utf16 = new TextDecoder('utf-16be');

/** Longest text kept from any one field: enough for any real title, not enough to flood a page. */
export const MAX_TEXT = 2000;

/** Text without trailing NULs or control characters, cut to `MAX_TEXT` characters. */
export function cleanText(value: string): string {
  // Control and bidirectional-override characters are dropped so that a field cannot rearrange
  // or disguise what is shown around it.
  const cleaned = value
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
  return cleaned.length > MAX_TEXT ? cleaned.slice(0, MAX_TEXT) : cleaned;
}

export function textOf(b: Uint8Array, encoding: 'utf-8' | 'utf-16be' = 'utf-8'): string {
  const slice = b.length > MAX_TEXT * 4 ? b.subarray(0, MAX_TEXT * 4) : b;
  return cleanText((encoding === 'utf-8' ? utf8 : utf16).decode(slice));
}

export function hex(value: number, digits: number): string {
  return value.toString(16).toUpperCase().padStart(digits, '0');
}
