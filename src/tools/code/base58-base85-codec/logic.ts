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

/**
 * Rewrites a big-endian number from one base to another. Work is done on limbs
 * of `to^k`, the largest power that keeps every intermediate product an exact
 * integer in a double, which makes it several times faster than digit by digit.
 */
function convertRadix(digits: ArrayLike<number>, from: number, to: number): number[] {
  let k = 1;
  while (to ** (k + 1) * from < Number.MAX_SAFE_INTEGER) k += 1;
  const limbBase = to ** k;
  // Little-endian limbs.
  const limbs: number[] = [];
  for (let i = 0; i < digits.length; i += 1) {
    let carry = digits[i] ?? 0;
    for (let j = 0; j < limbs.length; j += 1) {
      const value = (limbs[j] ?? 0) * from + carry;
      carry = Math.floor(value / limbBase);
      limbs[j] = value - carry * limbBase;
    }
    while (carry > 0) {
      const next = Math.floor(carry / limbBase);
      limbs.push(carry - next * limbBase);
      carry = next;
    }
  }
  const out: number[] = [];
  for (const limb of limbs) {
    let value = limb;
    for (let d = 0; d < k; d += 1) {
      const next = Math.floor(value / to);
      out.push(value - next * to);
      value = next;
    }
  }
  while (out.length > 0 && out[out.length - 1] === 0) out.pop();
  return out.reverse();
}

/** Base58 or Base62: leading zero bytes become leading zero digits, as Bitcoin does. */
export function encodeRadix(bytes: Uint8Array, alphabet: string, name: string): string {
  if (bytes.length > MAX_RADIX_BYTES) {
    throw new ToolError(s.tooLong(name, formatBytes(MAX_RADIX_BYTES)));
  }
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  const digits = convertRadix(bytes.subarray(zeros), 256, alphabet.length);
  const zero = alphabet[0] ?? '';
  return zero.repeat(zeros) + digits.map((digit) => alphabet[digit]).join('');
}

/** Yields each character that is not whitespace, with its 1-based position in the text. */
function* significant(text: string, offset = 0): Generator<[string, number]> {
  let position = offset;
  for (const character of text) {
    position += 1;
    if (!/\s/.test(character)) yield [character, position];
  }
}

export function decodeRadix(text: string, alphabet: string, name: string): Uint8Array {
  const values: number[] = [];
  for (const [character, position] of significant(text)) {
    const value = alphabet.indexOf(character);
    if (value < 0 || character.length !== 1) {
      throw new ToolError(s.badCharacterAt(character, name, position));
    }
    values.push(value);
  }
  if (values.length > MAX_RADIX_CHARACTERS) {
    throw new ToolError(s.tooLong(name, formatBytes(MAX_RADIX_BYTES)));
  }
  let zeros = 0;
  while (zeros < values.length && values[zeros] === 0) zeros += 1;
  const bytes = convertRadix(values.slice(zeros), alphabet.length, 256);
  const out = new Uint8Array(zeros + bytes.length);
  out.set(bytes, zeros);
  return out;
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
  for (const [character, position] of significant(body, offset)) {
    if (character === 'z') {
      if (group.length > 0) throw new ToolError(s.zInsideGroup);
      out.push(0, 0, 0, 0);
      continue;
    }
    const code = character.charCodeAt(0);
    if (character.length !== 1 || code < 33 || code > 117) {
      throw new ToolError(s.badCharacterAt(character, ENCODING_NAMES.ascii85, position));
    }
    group.push(character);
    value = value * 85 + (code - 33);
    if (group.length === 5) {
      flush(4);
      group = [];
      value = 0;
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
  for (const [character, position] of significant(text)) {
    const value = Z85_ALPHABET.indexOf(character);
    if (value < 0 || character.length !== 1) {
      throw new ToolError(s.badCharacterAt(character, ENCODING_NAMES.z85, position));
    }
    values.push(value);
    characters.push(character);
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
