import { decodeUtf8, formatNumbers, parseBytes, utf8Bytes } from '@/engines/byte-codec';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

export type Variant = Options['variant'];

// RFC 4648, sections 6 and 7.
const ALPHABETS: Record<Variant, string> = {
  standard: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',
  hex: '0123456789ABCDEFGHIJKLMNOPQRSTUV',
};

// Characters left over after the last whole group of eight that can still end on a byte boundary.
const VALID_REMAINDERS = new Set([0, 2, 4, 5, 7]);

export function encodeBase32(bytes: Uint8Array, variant: Variant, padding = true): string {
  const alphabet = ALPHABETS[variant];
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(buffer >> bits) & 31];
    }
  }
  if (bits > 0) output += alphabet[(buffer << (5 - bits)) & 31];
  if (padding) output += '='.repeat((8 - (output.length % 8)) % 8);
  return output;
}

function variantName(variant: Variant): string {
  return variant === 'standard' ? s.standardName : s.extendedHexName;
}

/**
 * Lenient where it is safe to be: case, spaces, dashes and missing padding are
 * accepted, as people copy TOTP secrets in groups. Strict where data would be
 * lost: an unknown character, padding in the middle or an impossible length.
 */
export function decodeBase32(text: string, variant: Variant): Uint8Array {
  const cleaned = text.replace(/[\s-]+/g, '').toUpperCase();
  const body = cleaned.replace(/=+$/, '');
  if (body.includes('=')) throw new ToolError(s.misplacedPadding);
  const alphabet = ALPHABETS[variant];
  const other: Variant = variant === 'standard' ? 'hex' : 'standard';
  const bytes = new Uint8Array(Math.floor((body.length * 5) / 8));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (const character of body) {
    const value = alphabet.indexOf(character);
    if (value < 0) {
      if (ALPHABETS[other].includes(character)) {
        throw new ToolError(s.otherVariant(character, variantName(variant), variantName(other)));
      }
      throw new ToolError(s.badCharacter(character, variantName(variant)));
    }
    buffer = ((buffer << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[index] = (buffer >> bits) & 0xff;
      index += 1;
    }
  }
  if (!VALID_REMAINDERS.has(body.length % 8)) throw new ToolError(s.badLength(body.length));
  return bytes;
}

export type Base32Result = { output: string; note?: string };

const toHex = (bytes: Uint8Array) =>
  formatNumbers(bytes, { radix: 'hex', separator: ' ', minDigits: 2 });

export function convertBase32(input: string, options: Options): Base32Result {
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
    return { output: encodeBase32(bytes, options.variant, options.padding) };
  }

  const bytes = decodeBase32(input, options.variant);
  if (options.bytesAs === 'hex') return { output: toHex(bytes) };
  const { text, invalid } = decodeUtf8(bytes);
  if (invalid.length > 0) return { output: toHex(bytes), note: s.binaryNote(bytes.length) };
  return { output: text };
}
