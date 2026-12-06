import { codePoints, formatNumbers, fromCodePoints, parseCodePoints } from '@/engines/byte-codec';
import type { Options } from './options';

export type { Options };

const SEPARATORS: Record<Options['separator'], string> = {
  space: ' ',
  comma: ', ',
  newline: '\n',
};

/** Text to U+XXXX notation: one entry per code point, so an emoji is one entry, not two. */
export function toCodePoints(text: string, options: Options): string {
  return formatNumbers(codePoints(text), {
    radix: 'hex',
    prefix: 'U+',
    minDigits: 4,
    uppercase: options.uppercase,
    separator: SEPARATORS[options.separator],
  });
}

/**
 * Code points back to text. Accepts U+0041, 0x41, \u{41}, A and bare hex,
 * separated by spaces, commas or new lines.
 */
export function fromCodePointText(text: string): string {
  return fromCodePoints(parseCodePoints(text.replace(/\\u\{?/gi, ' '), 'hex'));
}

export function convertCodePoints(input: string, options: Options): string {
  return options.mode === 'encode' ? toCodePoints(input, options) : fromCodePointText(input);
}
