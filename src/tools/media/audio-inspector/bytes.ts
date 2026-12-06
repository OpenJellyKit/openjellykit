/**
 * Bounds-checked reading of file headers. Every read past the end gives 0 or
 * an empty string instead of throwing, because the headers being read come
 * from the file and may lie about their own sizes.
 */

/** Random access to a file without reading all of it. */
export type ByteSource = {
  size: number;
  read: (offset: number, length: number) => Promise<Uint8Array>;
};

/** A ByteSource over bytes already in memory (tests, small files). */
export function memorySource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read: async (offset, length) =>
      bytes.subarray(Math.max(0, offset), Math.min(bytes.length, offset + Math.max(0, length))),
  };
}

/** A ByteSource over a File or Blob, reading only the slices asked for. */
export function blobSource(blob: Blob): ByteSource {
  return {
    size: blob.size,
    read: async (offset, length) =>
      new Uint8Array(await blob.slice(offset, offset + Math.max(0, length)).arrayBuffer()),
  };
}

export const u8 = (bytes: Uint8Array, at: number): number => bytes[at] ?? 0;

export const u16be = (bytes: Uint8Array, at: number): number =>
  (u8(bytes, at) << 8) | u8(bytes, at + 1);
export const u16le = (bytes: Uint8Array, at: number): number =>
  u8(bytes, at) | (u8(bytes, at + 1) << 8);
export const u24be = (bytes: Uint8Array, at: number): number =>
  (u8(bytes, at) << 16) | (u8(bytes, at + 1) << 8) | u8(bytes, at + 2);
export const u32be = (bytes: Uint8Array, at: number): number =>
  ((u8(bytes, at) << 24) >>> 0) +
  ((u8(bytes, at + 1) << 16) | (u8(bytes, at + 2) << 8) | u8(bytes, at + 3));
export const u32le = (bytes: Uint8Array, at: number): number =>
  ((u8(bytes, at + 3) << 24) >>> 0) +
  ((u8(bytes, at + 2) << 16) | (u8(bytes, at + 1) << 8) | u8(bytes, at));
/** 64-bit big-endian, exact up to 2^53. */
export const u64be = (bytes: Uint8Array, at: number): number =>
  u32be(bytes, at) * 2 ** 32 + u32be(bytes, at + 4);
export const u64le = (bytes: Uint8Array, at: number): number =>
  u32le(bytes, at + 4) * 2 ** 32 + u32le(bytes, at);
/** An Ogg granule position: -1 when the page ends no packet, else a 64-bit count. */
export const granule = (bytes: Uint8Array, at: number): number =>
  u32le(bytes, at + 4) >= 0x8000_0000 ? -1 : u64le(bytes, at);
/** Four 7-bit bytes, as ID3 writes sizes. */
export const synchsafe = (bytes: Uint8Array, at: number): number =>
  ((u8(bytes, at) & 0x7f) << 21) |
  ((u8(bytes, at + 1) & 0x7f) << 14) |
  ((u8(bytes, at + 2) & 0x7f) << 7) |
  (u8(bytes, at + 3) & 0x7f);

/** Plain ASCII of a fixed length (box and chunk names); stops at the end of the bytes. */
export function ascii(bytes: Uint8Array, at: number, length: number): string {
  let out = '';
  for (let index = at; index < Math.min(bytes.length, at + length); index += 1) {
    out += String.fromCharCode(u8(bytes, index));
  }
  return out;
}

export const startsWith = (bytes: Uint8Array, at: number, tag: string): boolean =>
  ascii(bytes, at, tag.length) === tag;

export type TextEncoding = 'latin1' | 'utf-16' | 'utf-16be' | 'utf-8';

const decoders = new Map<string, TextDecoder>();
function decoder(label: string): TextDecoder {
  let found = decoders.get(label);
  if (!found) {
    found = new TextDecoder(label);
    decoders.set(label, found);
  }
  return found;
}

/**
 * Decodes text in one of the encodings tags use. UTF-16 without a byte-order
 * mark is read as little-endian, as most writers do. Nulls at the end go.
 */
export function decodeText(bytes: Uint8Array, encoding: TextEncoding): string {
  let data = bytes;
  let label: string = encoding === 'latin1' ? 'windows-1252' : encoding;
  if (encoding === 'utf-16') {
    if (u8(data, 0) === 0xfe && u8(data, 1) === 0xff) {
      label = 'utf-16be';
      data = data.subarray(2);
    } else {
      label = 'utf-16le';
      if (u8(data, 0) === 0xff && u8(data, 1) === 0xfe) data = data.subarray(2);
    }
  }
  return decoder(label).decode(data).replace(/\0+$/, '');
}
