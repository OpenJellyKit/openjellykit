import {
  BYTE_WIDTH,
  codePoints,
  decodeUtf8,
  formatNumbers,
  fromCodePoints,
  parseBytes,
  parseCodePoints,
  type Radix,
  utf8Bytes,
} from '@/engines/byte-codec';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

export type ConversionResult = { output: string; note?: string };

const SEPARATORS: Record<Options['separator'], string> = {
  space: ' ',
  comma: ', ',
  newline: '\n',
  none: '',
};

const PREFIXES: Record<Radix, string> = { hex: '0x', binary: '0b', octal: '0o', decimal: '' };

// A code point is written with at least as many digits as its usual notation uses.
const CODE_POINT_WIDTH: Record<Radix, number> = { hex: 4, binary: 8, octal: 1, decimal: 1 };

export function convertText(input: string, options: Options): ConversionResult {
  const radix = options.format;
  if (options.mode === 'decode') {
    if (options.units === 'codepoints') {
      return { output: fromCodePoints(parseCodePoints(input, radix)) };
    }
    const { text, invalid } = decodeUtf8(parseBytes(input, radix));
    const first = invalid[0];
    if (first === undefined) return { output: text };
    return { output: text, note: s.invalidSequences(invalid.length, first) };
  }

  const values = options.units === 'codepoints' ? codePoints(input) : utf8Bytes(input);
  const prefix = options.prefix ? PREFIXES[radix] : '';
  const output = formatNumbers(values, {
    radix,
    separator: SEPARATORS[options.separator],
    prefix,
    uppercase: options.uppercase && radix === 'hex',
    minDigits: options.units === 'codepoints' ? CODE_POINT_WIDTH[radix] : BYTE_WIDTH[radix],
  });
  // Fixed-width bytes, or a prefix before each number, can still be split apart again.
  const readable = (options.units === 'bytes' && radix !== 'decimal') || prefix !== '';
  if (options.separator === 'none' && !readable && values.length > 1) {
    return { output, note: s.ambiguous };
  }
  return { output };
}
