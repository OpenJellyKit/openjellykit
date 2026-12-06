/**
 * Byte order marks: finding the Unicode signature a text file may start with, and taking it off
 * or putting one on. Works on bytes, never on decoded text, so a file goes back out exactly as it
 * came in apart from the mark itself.
 *
 * Used by the file tools that remove or add a mark, and by those that must know a file's code
 * unit width before touching its bytes (line endings in UTF-16 are two bytes wide).
 */

export type BomEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'utf-32le' | 'utf-32be';

/** The mark of each encoding, as the bytes that start the file. */
export const BOM_BYTES: Readonly<Record<BomEncoding, readonly number[]>> = {
  'utf-8': [0xef, 0xbb, 0xbf],
  'utf-16le': [0xff, 0xfe],
  'utf-16be': [0xfe, 0xff],
  'utf-32le': [0xff, 0xfe, 0x00, 0x00],
  'utf-32be': [0x00, 0x00, 0xfe, 0xff],
};

/** How many bytes one code unit of the encoding takes. */
export const UNIT_WIDTH: Readonly<Record<BomEncoding, 1 | 2 | 4>> = {
  'utf-8': 1,
  'utf-16le': 2,
  'utf-16be': 2,
  'utf-32le': 4,
  'utf-32be': 4,
};

export type Bom = { encoding: BomEncoding; length: number };

// UTF-32LE is tried before UTF-16LE: its mark starts with the UTF-16LE one.
const ORDER: readonly BomEncoding[] = ['utf-32le', 'utf-32be', 'utf-8', 'utf-16le', 'utf-16be'];

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((byte, index) => bytes[index] === byte);
}

/**
 * The mark the bytes start with, or null. `FF FE 00 00` is read as UTF-32LE, as every decoder
 * does, although a UTF-16LE file whose first character is U+0000 starts the same way.
 */
export function detectBom(bytes: Uint8Array): Bom | null {
  for (const encoding of ORDER) {
    const mark = BOM_BYTES[encoding];
    if (startsWith(bytes, mark)) return { encoding, length: mark.length };
  }
  return null;
}

/** The bytes without their mark. The same array when there is none. */
export function stripBom(bytes: Uint8Array): Uint8Array {
  const bom = detectBom(bytes);
  return bom ? bytes.subarray(bom.length) : bytes;
}

/** The bytes with the given mark in front of them. Does not look for a mark already there. */
export function prependBom(bytes: Uint8Array, encoding: BomEncoding): Uint8Array {
  const mark = BOM_BYTES[encoding];
  const out = new Uint8Array(mark.length + bytes.length);
  out.set(mark, 0);
  out.set(bytes, mark.length);
  return out;
}

/** True when the bytes are well-formed UTF-8 (a mark, if any, is allowed). */
export function isUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}
