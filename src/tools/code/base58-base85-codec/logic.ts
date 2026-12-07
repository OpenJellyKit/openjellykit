import { decodeUtf8, formatNumbers, parseBytes, utf8Bytes } from '@/engines/byte-codec';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

export type Encoding = Options['encoding'];
export type Base62Order = Options['base62Order'];

const DIGITS = '0123456789';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';

/** Bitcoin's alphabet: no 0, O, I or l, which are easy to misread. */
export const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export const BASE62_ALPHABETS: Record<Base62Order, string> = {
  upperFirst: DIGITS + UPPER + LOWER,
  lowerFirst: DIGITS + LOWER + UPPER,
};

/** ZeroMQ RFC 32. */
export const Z85_ALPHABET =
  '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#';

/**
 * Base58 and Base62 treat the input as one big number, which costs time in the
 * square of its length. These caps keep a run well under a second.
 */
export const MAX_RADIX_BYTES = 16 * 1024;
export const MAX_RADIX_CHARACTERS = 24 * 1024;

const ENCODING_NAMES: Record<Encoding, string> = {
  base58: s.base58Name,
  base62: s.base62Name,
  ascii85: s.ascii85Name,
  z85: s.z85Name,
};

const HEX_BYTES: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, '0'),
);

const HEX_NIBBLE = new Int8Array(128).fill(-1);
for (let i = 0; i < 10; i += 1) HEX_NIBBLE[48 + i] = i;
for (let i = 0; i < 6; i += 1) {
  HEX_NIBBLE[65 + i] = 10 + i;
  HEX_NIBBLE[97 + i] = 10 + i;
}

const alphabetTables = new Map<string, Int8Array>();

function lookupTable(alphabet: string): Int8Array {
  let table = alphabetTables.get(alphabet);
  if (!table) {
    table = new Int8Array(128).fill(-1);
    for (let i = 0; i < alphabet.length; i += 1) {
      const code = alphabet.charCodeAt(i);
      if (code < 128) table[code] = i;
    }
    alphabetTables.set(alphabet, table);
  }
  return table;
}

const Z85_TABLE = lookupTable(Z85_ALPHABET);

function maxChunkDigits(radix: number): { digits: number; base: number } {
  let digits = 1;
  let base = radix;
  while (base * radix <= Number.MAX_SAFE_INTEGER) {
    base *= radix;
    digits += 1;
  }
  return { digits, base };
}

function bytesToBigInt(bytes: Uint8Array, from: number): bigint {
  const len = bytes.length - from;
  if (len <= 0) return 0n;
  const hex = new Array<string>(len);
  for (let i = 0; i < len; i += 1) hex[i] = HEX_BYTES[bytes[from + i]!]!;
  return BigInt('0x' + hex.join(''));
}

function bigIntToBytes(value: bigint, leadingZeros: number): Uint8Array {
  if (value === 0n) return new Uint8Array(leadingZeros);
  const hex = value.toString(16);
  const odd = hex.length & 1;
  const byteLen = (hex.length + odd) >> 1;
  const out = new Uint8Array(leadingZeros + byteLen);
  let h = 0;
  let o = leadingZeros;
  if (odd) {
    out[o++] = HEX_NIBBLE[hex.charCodeAt(0)]!;
    h = 1;
  }
  while (h < hex.length) {
    out[o++] = (HEX_NIBBLE[hex.charCodeAt(h)]! << 4) | HEX_NIBBLE[hex.charCodeAt(h + 1)]!;
    h += 2;
  }
  return out;
}

/**
 * Encodes a positive BigInt into `alphabet` using divide-and-conquer splitting
 * (`O(N log^2 N)` instead of `O(N^2)` schoolbook division).
 */
function encodeBigIntRadix(value: bigint, alphabet: string): string {
  if (value === 0n) return '';
  const radix = alphabet.length;
  const { digits: chunkDigits, base: chunkBaseNum } = maxChunkDigits(radix);
  const chunkBase = BigInt(chunkBaseNum);
  const zeroChar = alphabet[0] ?? '';

  const powers: bigint[] = [chunkBase];
  while (powers[powers.length - 1]! <= value) {
    const last = powers[powers.length - 1]!;
    powers.push(last * last);
  }

  const out: string[] = [];
  const buf = new Array<string>(chunkDigits);

  const emit = (n: bigint, level: number, pad: boolean): void => {
    if (level === 0) {
      let rest = Number(n);
      if (pad) {
        for (let i = chunkDigits - 1; i >= 0; i -= 1) {
          const next = Math.floor(rest / radix);
          buf[i] = alphabet[rest - next * radix]!;
          rest = next;
        }
        out.push(buf.join(''));
      } else {
        if (rest === 0) return;
        let start = chunkDigits;
        while (rest > 0) {
          const next = Math.floor(rest / radix);
          buf[--start] = alphabet[rest - next * radix]!;
          rest = next;
        }
        out.push(buf.slice(start).join(''));
      }
      return;
    }
    const divisor = powers[level - 1]!;
    const hi = n / divisor;
    const lo = n - hi * divisor;
    if (!pad && hi === 0n) {
      emit(lo, level - 1, false);
    } else {
      emit(hi, level - 1, pad);
      emit(lo, level - 1, true);
    }
  };

  // Skip the unused top power strictly greater than `value`.
  emit(value, powers.length - 1, false);
  return out.length === 0 ? zeroChar : out.join('');
}

/**
 * Converts big-endian base-`radix` digits into a BigInt using pairwise
 * bottom-up reduction (`O(N log^2 N)`).
 */
function digitsToBigInt(values: readonly number[], from: number, radix: number): bigint {
  const count = values.length - from;
  if (count <= 0) return 0n;
  const { digits: chunkDigits, base: chunkBaseNum } = maxChunkDigits(radix);
  const chunks: bigint[] = [];
  const firstLen = count % chunkDigits || chunkDigits;

  let idx = from;
  let first = 0;
  for (let i = 0; i < firstLen; i += 1) first = first * radix + values[idx++]!;
  chunks.push(BigInt(first));

  while (idx < values.length) {
    let acc = 0;
    for (let i = 0; i < chunkDigits; i += 1) acc = acc * radix + values[idx++]!;
    chunks.push(BigInt(acc));
  }

  let layer = chunks;
  let base = BigInt(chunkBaseNum);
  while (layer.length > 1) {
    const len = layer.length;
    const next: bigint[] = [];
    let i = 0;
    if ((len & 1) === 1) {
      next.push(layer[0]!);
      i = 1;
    }
    for (; i < len; i += 2) {
      next.push(layer[i]! * base + layer[i + 1]!);
    }
    layer = next;
    base = base * base;
  }
  return layer[0]!;
}

/** Base58 or Base62: leading zero bytes become leading zero digits, as Bitcoin does. */
export function encodeRadix(bytes: Uint8Array, alphabet: string, name: string): string {
  if (bytes.length > MAX_RADIX_BYTES) {
    throw new ToolError(s.tooLong(name, formatBytes(MAX_RADIX_BYTES)));
  }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  const zero = alphabet[0] ?? '';
  if (zeros === bytes.length) return zero.repeat(zeros);
  const value = bytesToBigInt(bytes, zeros);
  return zero.repeat(zeros) + encodeBigIntRadix(value, alphabet);
}

export function decodeRadix(text: string, alphabet: string, name: string): Uint8Array {
  const table = lookupTable(alphabet);
  const values: number[] = [];
  let position = 0;
  for (let i = 0; i < text.length; i += 1) {
    position += 1;
    const code = text.charCodeAt(i);
    if (code < 128) {
      if (code === 32 || (code >= 9 && code <= 13)) continue;
      const value = table[code]!;
      if (value < 0) throw new ToolError(s.badCharacterAt(text[i]!, name, position));
      if (values.length >= MAX_RADIX_CHARACTERS) {
        throw new ToolError(s.tooLong(name, formatBytes(MAX_RADIX_BYTES)));
      }
      values.push(value);
    } else {
      const cp = text.codePointAt(i)!;
      const ch = cp > 0xffff ? text.slice(i, i + 2) : text[i]!;
      if (cp > 0xffff) i += 1;
      if (/\s/.test(ch)) continue;
      throw new ToolError(s.badCharacterAt(ch, name, position));
    }
  }
  let zeros = 0;
  while (zeros < values.length && values[zeros] === 0) zeros += 1;
  if (zeros === values.length) return new Uint8Array(zeros);
  const value = digitsToBigInt(values, zeros, alphabet.length);
  return bigIntToBytes(value, zeros);
}

function groupValue(bytes: Uint8Array, at: number): number {
  return (
    (bytes[at] ?? 0) * 0x1000000 +
    (bytes[at + 1] ?? 0) * 0x10000 +
    (bytes[at + 2] ?? 0) * 0x100 +
    (bytes[at + 3] ?? 0)
  );
}

function fiveDigits(value: number, alphabet: (digit: number) => string): string {
  let out = '';
  let rest = value;
  for (let i = 0; i < 5; i += 1) {
    const next = Math.floor(rest / 85);
    out = alphabet(rest - next * 85) + out;
    rest = next;
  }
  return out;
}

const ascii85Digit = (digit: number) => String.fromCharCode(33 + digit);

/** btoa-style Ascii85, with "z" for a whole group of zeros. */
export function encodeAscii85(bytes: Uint8Array, delimiters = false): string {
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 4) {
    const length = Math.min(4, bytes.length - at);
    const value = groupValue(bytes, at);
    if (length === 4 && value === 0) parts.push('z');
    else parts.push(fiveDigits(value, ascii85Digit).slice(0, length + 1));
  }
  const body = parts.join('');
  return delimiters ? `<~${body}~>` : body;
}

function writeGroup(out: number[], value: number, count: number): void {
  const group = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  for (let i = 0; i < count; i += 1) out.push(group[i] ?? 0);
}

/** Accepts whitespace anywhere and the <~ ~> delimiters of Adobe's variant. */
export function decodeAscii85(text: string): Uint8Array {
  let body = text.trim();
  // Positions in messages count from the start of what the person typed.
  let offset = text.length - text.trimStart().length;
  if (body.startsWith('<~')) {
    body = body.slice(2);
    offset += 2;
  }
  if (body.endsWith('~>')) body = body.slice(0, -2);
  const out: number[] = [];
  let group: string[] = [];
  let value = 0;
  const flush = (count: number) => {
    if (value > 0xffffffff) throw new ToolError(s.overflow(group.join(''), ENCODING_NAMES.ascii85));
    writeGroup(out, value, count);
  };
  let position = offset;
  for (let i = 0; i < body.length; i += 1) {
    position += 1;
    const code = body.charCodeAt(i);
    if (code < 128) {
      if (code === 32 || (code >= 9 && code <= 13)) continue;
      if (code === 122) {
        if (group.length > 0) throw new ToolError(s.zInsideGroup);
        out.push(0, 0, 0, 0);
        continue;
      }
      if (code < 33 || code > 117) {
        throw new ToolError(s.badCharacterAt(body[i]!, ENCODING_NAMES.ascii85, position));
      }
      group.push(body[i]!);
      value = value * 85 + (code - 33);
      if (group.length === 5) {
        flush(4);
        group = [];
        value = 0;
      }
    } else {
      const cp = body.codePointAt(i)!;
      const ch = cp > 0xffff ? body.slice(i, i + 2) : body[i]!;
      if (cp > 0xffff) i += 1;
      if (/\s/.test(ch)) continue;
      throw new ToolError(s.badCharacterAt(ch, ENCODING_NAMES.ascii85, position));
    }
  }
  if (group.length === 1) throw new ToolError(s.danglingCharacter);
  if (group.length > 1) {
    const count = group.length - 1;
    for (let i = group.length; i < 5; i += 1) value = value * 85 + 84;
    flush(count);
  }
  return Uint8Array.from(out);
}

export function encodeZ85(bytes: Uint8Array): string {
  if (bytes.length % 4 !== 0) throw new ToolError(s.z85Length(bytes.length));
  const parts: string[] = [];
  const digit = (d: number) => Z85_ALPHABET[d] ?? '';
  for (let at = 0; at < bytes.length; at += 4) parts.push(fiveDigits(groupValue(bytes, at), digit));
  return parts.join('');
}

export function decodeZ85(text: string): Uint8Array {
  const values: number[] = [];
  const characters: string[] = [];
  let position = 0;
  for (let i = 0; i < text.length; i += 1) {
    position += 1;
    const code = text.charCodeAt(i);
    if (code < 128) {
      if (code === 32 || (code >= 9 && code <= 13)) continue;
      const value = Z85_TABLE[code]!;
      if (value < 0) {
        throw new ToolError(s.badCharacterAt(text[i]!, ENCODING_NAMES.z85, position));
      }
      values.push(value);
      characters.push(text[i]!);
    } else {
      const cp = text.codePointAt(i)!;
      const ch = cp > 0xffff ? text.slice(i, i + 2) : text[i]!;
      if (cp > 0xffff) i += 1;
      if (/\s/.test(ch)) continue;
      throw new ToolError(s.badCharacterAt(ch, ENCODING_NAMES.z85, position));
    }
  }
  if (values.length % 5 !== 0) throw new ToolError(s.z85DecodeLength(values.length));
  const out: number[] = [];
  for (let at = 0; at < values.length; at += 5) {
    let value = 0;
    for (let i = 0; i < 5; i += 1) value = value * 85 + (values[at + i] ?? 0);
    if (value > 0xffffffff) {
      throw new ToolError(s.overflow(characters.slice(at, at + 5).join(''), ENCODING_NAMES.z85));
    }
    writeGroup(out, value, 4);
  }
  return Uint8Array.from(out);
}

export function encodeBytes(bytes: Uint8Array, options: Options): string {
  switch (options.encoding) {
    case 'base58':
      return encodeRadix(bytes, BASE58_ALPHABET, ENCODING_NAMES.base58);
    case 'base62':
      return encodeRadix(bytes, BASE62_ALPHABETS[options.base62Order], ENCODING_NAMES.base62);
    case 'ascii85':
      return encodeAscii85(bytes, options.delimiters);
    case 'z85':
      return encodeZ85(bytes);
  }
}

export function decodeText(text: string, options: Options): Uint8Array {
  switch (options.encoding) {
    case 'base58':
      return decodeRadix(text, BASE58_ALPHABET, ENCODING_NAMES.base58);
    case 'base62':
      return decodeRadix(text, BASE62_ALPHABETS[options.base62Order], ENCODING_NAMES.base62);
    case 'ascii85':
      return decodeAscii85(text);
    case 'z85':
      return decodeZ85(text);
  }
}

export type CodecResult = { output: string; note?: string };

const toHex = (bytes: Uint8Array) =>
  formatNumbers(bytes, { radix: 'hex', separator: ' ', minDigits: 2 });

export function convert(input: string, options: Options): CodecResult {
  if (options.mode === 'encode') {
    let bytes: Uint8Array;
    if (options.bytesAs === 'hex') {
      try {
        bytes = parseBytes(input, 'hex');
      } catch {
        throw new ToolError(s.notHex);
      }
    } else {
      bytes = utf8Bytes(input);
    }
    return { output: encodeBytes(bytes, options) };
  }
  const bytes = decodeText(input, options);
  if (options.bytesAs === 'hex') return { output: toHex(bytes) };
  const { text, invalid } = decodeUtf8(bytes);
  if (invalid.length > 0) return { output: toHex(bytes), note: s.binaryNote(bytes.length) };
  return { output: text };
}
