import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * Text as numbers and back: UTF-8 bytes or Unicode code points, written in
 * hexadecimal, binary, octal or decimal. Shared by the text-to-hex family and
 * the code point tools.
 */

export type Radix = 'hex' | 'binary' | 'octal' | 'decimal';

export const RADIX_BASE: Record<Radix, number> = { hex: 16, binary: 2, octal: 8, decimal: 10 };

/** Digits a byte takes when written at full width. */
export const BYTE_WIDTH: Record<Radix, number> = { hex: 2, binary: 8, octal: 3, decimal: 1 };

const DIGITS: Record<Radix, RegExp> = {
  hex: /^[0-9a-f]+$/i,
  binary: /^[01]+$/,
  octal: /^[0-7]+$/,
  decimal: /^[0-9]+$/,
};

// Prefixes people paste, removed wherever they appear so that "\x48\x65" splits too.
const PREFIXES: Record<Radix, RegExp> = {
  hex: /0x|\\x|%/gi,
  binary: /0b/gi,
  octal: /0o|\\/gi,
  decimal: /&#/g,
};

const SEPARATORS = /[\s,;:|[\](){}"'`-]+/;

const MAX_CODE_POINT = 0x10ffff;

export type NumberFormat = {
  radix: Radix;
  separator: string;
  prefix?: string;
  uppercase?: boolean;
  /** Pad each number with zeros to at least this many digits. */
  minDigits?: number;
};

export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function codePoints(text: string): number[] {
  const points: number[] = [];
  for (const character of text) points.push(character.codePointAt(0) ?? 0);
  return points;
}

export function fromCodePoints(points: readonly number[]): string {
  let text = '';
  // Chunked: String.fromCodePoint with a huge spread overflows the call stack.
  for (let start = 0; start < points.length; start += 4096) {
    text += String.fromCodePoint(...points.slice(start, start + 4096));
  }
  return text;
}

export function formatNumbers(values: Iterable<number>, format: NumberFormat): string {
  const base = RADIX_BASE[format.radix];
  const prefix = format.prefix ?? '';
  const minDigits = format.minDigits ?? 1;
  const parts: string[] = [];
  for (const value of values) {
    let digits = value.toString(base).padStart(minDigits, '0');
    if (format.uppercase) digits = digits.toUpperCase();
    parts.push(prefix + digits);
  }
  return parts.join(format.separator);
}

function tokens(text: string, radix: Radix): string[] {
  return text
    .replace(PREFIXES[radix], ' ')
    .split(SEPARATORS)
    .filter((token) => token !== '');
}

function radixName(radix: Radix): string {
  return s[radix];
}

/**
 * Reads byte values written in one radix. Numbers may be separated by spaces,
 * commas and similar, carry the usual prefixes (0x, \x, %, 0b, 0o, \), or for
 * the fixed-width radixes run together ("48656c6c6f").
 */
export function parseBytes(text: string, radix: Radix): Uint8Array {
  const width = BYTE_WIDTH[radix];
  const values: number[] = [];
  for (const token of tokens(text, radix)) {
    if (!DIGITS[radix].test(token)) throw new ToolError(s.badToken(token, radixName(radix)));
    let pieces: string[];
    if (radix === 'decimal' || token.length <= width) {
      pieces = [token];
    } else if (token.length % width === 0) {
      pieces = [];
      for (let at = 0; at < token.length; at += width) pieces.push(token.slice(at, at + width));
    } else {
      const trimmed = token.replace(/^0+(?=.)/, '');
      if (trimmed.length <= width) pieces = [trimmed];
      else if (radix === 'hex') throw new ToolError(s.oddHex(token));
      else throw new ToolError(s.ragged(token, width));
    }
    for (const piece of pieces) {
      const digits = piece.replace(/^0+(?=.)/, '');
      const value = digits.length > 9 ? Infinity : Number.parseInt(digits, RADIX_BASE[radix]);
      if (value > 255) throw new ToolError(s.byteTooLarge(piece));
      values.push(value);
    }
  }
  return Uint8Array.from(values);
}

/** Reads Unicode code points written in one radix, one number per character. */
export function parseCodePoints(text: string, radix: Radix): number[] {
  const values: number[] = [];
  const source = radix === 'hex' ? text.replace(/u\+/gi, ' ') : text;
  for (const token of tokens(source, radix)) {
    if (!DIGITS[radix].test(token)) throw new ToolError(s.badToken(token, radixName(radix)));
    const digits = token.replace(/^0+(?=.)/, '');
    const value = digits.length > 24 ? Infinity : Number.parseInt(digits, RADIX_BASE[radix]);
    if (value > MAX_CODE_POINT) throw new ToolError(s.codePointTooLarge(token));
    if (value >= 0xd800 && value <= 0xdfff) throw new ToolError(s.surrogate(token));
    values.push(value);
  }
  return values;
}

/**
 * Decodes UTF-8 the way browsers do (each broken sequence becomes one U+FFFD)
 * and reports the byte offset where each broken sequence starts.
 */
export function decodeUtf8(bytes: Uint8Array): { text: string; invalid: number[] } {
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  const invalid: number[] = [];
  let at = 0;
  while (at < bytes.length) {
    const lead = bytes[at] ?? 0;
    if (lead < 0x80) {
      at += 1;
      continue;
    }
    let need = 0;
    let lower = 0x80;
    let upper = 0xbf;
    if (lead >= 0xc2 && lead <= 0xdf) need = 1;
    else if (lead === 0xe0) [need, lower] = [2, 0xa0];
    else if (lead === 0xed) [need, upper] = [2, 0x9f];
    else if (lead >= 0xe1 && lead <= 0xef) need = 2;
    else if (lead === 0xf0) [need, lower] = [3, 0x90];
    else if (lead === 0xf4) [need, upper] = [3, 0x8f];
    else if (lead >= 0xf1 && lead <= 0xf3) need = 3;
    if (need === 0) {
      invalid.push(at);
      at += 1;
      continue;
    }
    let taken = 1;
    for (; taken <= need; taken += 1) {
      const next = bytes[at + taken];
      const low = taken === 1 ? lower : 0x80;
      const high = taken === 1 ? upper : 0xbf;
      if (next === undefined || next < low || next > high) break;
    }
    if (taken <= need) invalid.push(at);
    at += taken;
  }
  return { text, invalid };
}
