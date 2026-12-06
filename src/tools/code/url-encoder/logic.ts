import { ToolError } from '@/lib/errors';
import type { UrlCodecOptions } from './options';
import { s } from './strings';

export type Malformed = { index: number; sequence: string };
export type Decoded = { text: string; malformed: Malformed[] };
export type Converted = { output: string; note?: string };

/** Characters encodeURIComponent escapes and encodeURI leaves alone. */
const RESERVED = ';,/?:@&=+$#';

function characterPosition(text: string, index: number): number {
  return [...text.slice(0, index)].length + 1;
}

function checkWellFormed(text: string): void {
  // A lone surrogate is the one thing the encoders cannot represent in UTF-8.
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit < 0xd800 || unit > 0xdfff) continue;
    const next = text.charCodeAt(index + 1);
    if (unit <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      index++;
      continue;
    }
    throw new ToolError(s.loneSurrogate(characterPosition(text, index)), {
      detail: s.loneSurrogateDetail,
    });
  }
}

/**
 * application/x-www-form-urlencoded, as URLSearchParams writes it: only ASCII
 * letters, digits and * - . _ stay; a space becomes +.
 */
function encodeForm(text: string): string {
  return encodeURIComponent(text)
    .replace(/[!'()~]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+');
}

export function encode(text: string, scope: UrlCodecOptions['scope']): string {
  checkWellFormed(text);
  if (scope === 'uri') return encodeURI(text);
  if (scope === 'form') return encodeForm(text);
  return encodeURIComponent(text);
}

function hexByte(text: string, index: number): number | null {
  if (text[index] !== '%') return null;
  const hex = text.slice(index + 1, index + 3);
  return /^[0-9A-Fa-f]{2}$/.test(hex) ? Number.parseInt(hex, 16) : null;
}

/** Length of the UTF-8 sequence starting at `at`, or 0 when the bytes there are not one. */
function sequenceLength(bytes: number[], at: number): number {
  const lead = bytes[at] ?? 0;
  const inRange = (offset: number, low = 0x80, high = 0xbf) => {
    const byte = bytes[at + offset];
    return byte !== undefined && byte >= low && byte <= high;
  };
  if (lead < 0x80) return 1;
  if (lead >= 0xc2 && lead <= 0xdf) return inRange(1) ? 2 : 0;
  if (lead >= 0xe0 && lead <= 0xef) {
    const low = lead === 0xe0 ? 0xa0 : 0x80;
    const high = lead === 0xed ? 0x9f : 0xbf;
    return inRange(1, low, high) && inRange(2) ? 3 : 0;
  }
  if (lead >= 0xf0 && lead <= 0xf4) {
    const low = lead === 0xf0 ? 0x90 : 0x80;
    const high = lead === 0xf4 ? 0x8f : 0xbf;
    return inRange(1, low, high) && inRange(2) && inRange(3) ? 4 : 0;
  }
  return 0;
}

const DECODER = new TextDecoder('utf-8');

/**
 * Percent-decoding that never throws: every well-formed UTF-8 sequence is
 * decoded, and anything else (a % without two hex digits, bytes that are not
 * UTF-8) is kept exactly as written and reported.
 */
export function decode(text: string, plusAsSpace: boolean): Decoded {
  let out = '';
  const malformed: Malformed[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index] ?? '';
    if (char === '+' && plusAsSpace) {
      out += ' ';
      index++;
      continue;
    }
    if (char !== '%') {
      out += char;
      index++;
      continue;
    }
    const bytes: number[] = [];
    const starts: number[] = [];
    for (let byte = hexByte(text, index); byte !== null; byte = hexByte(text, index)) {
      bytes.push(byte);
      starts.push(index);
      index += 3;
    }
    if (bytes.length === 0) {
      malformed.push({ index, sequence: text.slice(index, index + 3) });
      out += '%';
      index++;
      continue;
    }
    let at = 0;
    while (at < bytes.length) {
      const length = sequenceLength(bytes, at);
      const start = starts[at] ?? 0;
      if (length === 0) {
        malformed.push({ index: start, sequence: text.slice(start, start + 3) });
        out += text.slice(start, start + 3);
        at++;
      } else {
        out += DECODER.decode(new Uint8Array(bytes.slice(at, at + length)));
        at += length;
      }
    }
  }
  return { text: out, malformed };
}

function listCharacters(characters: string[]): string {
  return characters.join(' ');
}

export function convert(input: string, options: UrlCodecOptions): Converted {
  if (options.mode === 'decode') {
    const { text, malformed } = decode(input, options.plusAsSpace);
    const first = malformed[0];
    if (!first) return { output: text };
    return {
      output: text,
      note: s.malformed(malformed.length, first.sequence, characterPosition(input, first.index)),
    };
  }
  const output = encode(input, options.scope);
  const present = [...RESERVED].filter((char) => input.includes(char));
  if (present.length === 0 || options.scope === 'form') return { output };
  return {
    output,
    note:
      options.scope === 'component'
        ? s.componentDiff(listCharacters(present))
        : s.uriDiff(listCharacters(present)),
  };
}
