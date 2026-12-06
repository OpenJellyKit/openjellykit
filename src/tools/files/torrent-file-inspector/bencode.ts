import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * Bencode, the encoding of .torrent files (BEP 3). Strings are byte strings,
 * so they are kept as bytes; dictionaries keep the byte span they were read
 * from, because the info hash is the SHA-1 of the info dictionary's exact
 * bytes, not of a re-encoding.
 */
export type BValue =
  | { kind: 'int'; value: number }
  | { kind: 'bytes'; value: Uint8Array }
  | { kind: 'list'; items: BValue[] }
  | { kind: 'dict'; entries: Map<string, BValue>; start: number; end: number };

/** Deeper than any real torrent nests (a v2 file tree is a folder per level). */
export const MAX_DEPTH = 200;

const UTF8 = new TextDecoder('utf-8', { fatal: false });

const D = 0x64; // d
const E = 0x65; // e
const I = 0x69; // i
const L = 0x6c; // l
const COLON = 0x3a;
const MINUS = 0x2d;
const ZERO = 0x30;
const NINE = 0x39;

export function decodeBencode(bytes: Uint8Array): BValue {
  let pos = 0;

  function fail(): never {
    throw new ToolError(s.notBencode, { detail: s.atByte(pos) });
  }

  function readDigits(stop: number): number {
    const begin = pos;
    let negative = false;
    if (bytes[pos] === MINUS) {
      negative = true;
      pos++;
    }
    let value = 0;
    let digits = 0;
    while (pos < bytes.length && bytes[pos] !== stop) {
      const byte = bytes[pos] as number;
      if (byte < ZERO || byte > NINE) fail();
      value = value * 10 + (byte - ZERO);
      digits++;
      pos++;
    }
    if (digits === 0 || pos >= bytes.length) {
      pos = begin;
      fail();
    }
    if (!Number.isSafeInteger(value)) throw new ToolError(s.numberTooLarge);
    pos++; // the stop byte
    return negative ? -value : value;
  }

  function readBytes(): Uint8Array {
    const length = readDigits(COLON);
    if (length < 0 || pos + length > bytes.length) fail();
    const value = bytes.subarray(pos, pos + length);
    pos += length;
    return value;
  }

  function read(depth: number): BValue {
    if (depth > MAX_DEPTH) throw new ToolError(s.tooDeep);
    const byte = bytes[pos];
    if (byte === undefined) fail();
    if (byte === I) {
      pos++;
      return { kind: 'int', value: readDigits(E) };
    }
    if (byte === L) {
      pos++;
      const items: BValue[] = [];
      while (bytes[pos] !== E) {
        if (pos >= bytes.length) fail();
        items.push(read(depth + 1));
      }
      pos++;
      return { kind: 'list', items };
    }
    if (byte === D) {
      const start = pos;
      pos++;
      const entries = new Map<string, BValue>();
      while (bytes[pos] !== E) {
        if (pos >= bytes.length) fail();
        const keyByte = bytes[pos] as number;
        if (keyByte < ZERO || keyByte > NINE) fail();
        const key = UTF8.decode(readBytes());
        entries.set(key, read(depth + 1));
      }
      pos++;
      return { kind: 'dict', entries, start, end: pos };
    }
    if (byte >= ZERO && byte <= NINE) return { kind: 'bytes', value: readBytes() };
    return fail();
  }

  if (bytes.length === 0) throw new ToolError(s.emptyFile);
  return read(0);
}

export function decodeText(bytes: Uint8Array): string {
  return UTF8.decode(bytes);
}
