import {
  entropyBits,
  randomString,
  secureRandomInt,
  type RandomInt,
} from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { MAX_LENGTH, MAX_SYMBOLS, MIN_LENGTH } from './limits';
import type { Options } from './options';
import { s } from './strings';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';

export const CHARSETS = {
  alphanumeric: UPPER + LOWER + DIGITS,
  letters: UPPER + LOWER,
  lowercase: LOWER + DIGITS,
  uppercase: UPPER + DIGITS,
  digits: DIGITS,
  hex: '0123456789abcdef',
  hexUpper: '0123456789ABCDEF',
  // Bitcoin's Base58 alphabet: digits and letters without 0, O, I and l.
  base58: '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz',
  urlSafe: UPPER + LOWER + DIGITS + '-_',
} as const satisfies Record<Exclude<Options['charset'], 'custom'>, string>;

/**
 * Splits text into the symbols a person sees: an emoji with a skin tone, or a
 * letter with a combining accent, is one symbol, not several code units.
 */
function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/** The distinct symbols of the chosen set, in first-seen order. */
export function alphabetOf(options: Pick<Options, 'charset' | 'custom'>): string[] {
  if (options.charset !== 'custom') return [...CHARSETS[options.charset]];
  const symbols = [...new Set(graphemes(options.custom.normalize('NFC')))].filter(
    (symbol) => !/^\s+$/u.test(symbol),
  );
  if (symbols.length < 2) throw new ToolError(s.needTwo);
  if (symbols.length > MAX_SYMBOLS) throw new ToolError(s.tooManySymbols(MAX_SYMBOLS));
  return symbols;
}

export function generateString(options: Options, random: RandomInt = secureRandomInt): string {
  const { length } = options;
  if (!Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new ToolError(s.chooseLength(MIN_LENGTH, MAX_LENGTH));
  }
  return randomString(alphabetOf(options), length, random);
}

/**
 * One sentence on the strength of strings made with these options, or null
 * while the options cannot make one (the shell shows that error itself).
 */
export function describeStrength(options: Options): string | null {
  let size: number;
  try {
    size = alphabetOf(options).length;
  } catch {
    return null;
  }
  return s.summary(size, formatNumber(entropyBits(size, options.length), 1));
}
