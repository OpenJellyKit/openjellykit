/**
 * Number-words engine: spells numbers out in English words, as cardinals
 * ("one hundred twenty-three") or ordinals ("one hundred twenty-third"), on
 * the short scale (a billion is 10⁹).
 *
 * Used by the number-to-words tool and by tools that write amounts in words.
 * Whole numbers are BigInt, so nothing is lost to floating point.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

const UNITS = s.units.split(' ');
const TENS = s.tens.split(' ');
const SCALES = s.scales.split(' ');
const IRREGULAR = new Map(
  s.ordinalIrregular.split(' ').map((pair) => pair.split(':') as [string, string]),
);

/** The longest whole number that can be named: one group of three per scale word, plus units. */
export const MAX_WHOLE_DIGITS = 3 * (SCALES.length + 1);
/** Decimals are read digit by digit; past this the result stops being useful. */
export const MAX_DECIMAL_DIGITS = 100;

export type WordsOptions = {
  /** British usage: "one hundred and five", "two thousand and ten". */
  and?: boolean;
};

export type ParsedNumber = {
  negative: boolean;
  whole: bigint;
  /** The digits after the decimal point exactly as written, possibly empty. */
  fraction: string;
};

/**
 * Reads a decimal number written with digits. Grouping commas, spaces and
 * underscores are ignored; a typographic minus sign is accepted.
 */
export function parseNumber(text: string): ParsedNumber {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.enterANumber);
  const cleaned = trimmed.replace(/[\s,_]/g, '').replace(/^−/, '-');
  const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  const wholeDigits = match?.[2] ?? '';
  const fraction = match?.[3] ?? '';
  if (!match || (wholeDigits === '' && fraction === '')) {
    throw new ToolError(s.notANumber(trimmed), { detail: s.notANumberDetail });
  }
  const significant = wholeDigits.replace(/^0+/, '');
  if (significant.length > MAX_WHOLE_DIGITS) {
    throw new ToolError(s.tooLarge, { detail: s.tooLargeDetail(MAX_WHOLE_DIGITS) });
  }
  if (fraction.length > MAX_DECIMAL_DIGITS) {
    throw new ToolError(s.tooManyDecimals(MAX_DECIMAL_DIGITS));
  }
  return {
    negative: match[1] === '-',
    whole: BigInt(significant || '0'),
    fraction,
  };
}

function underHundred(n: number): string {
  if (n < 20) return UNITS[n] ?? '';
  const tens = TENS[Math.floor(n / 10) - 2] ?? '';
  return n % 10 === 0 ? tens : `${tens}-${UNITS[n % 10] ?? ''}`;
}

function underThousand(n: number, and: boolean): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(UNITS[hundreds] ?? '', s.hundred);
  if (rest > 0) {
    if (hundreds > 0 && and) parts.push(s.and);
    parts.push(underHundred(rest));
  }
  return parts.join(' ');
}

/** Spells out a whole number of at most MAX_WHOLE_DIGITS digits, ignoring its sign. */
export function wholeToWords(value: bigint, options: WordsOptions = {}): string {
  const and = options.and ?? false;
  let n = value < 0n ? -value : value;
  if (n === 0n) return UNITS[0] ?? '';
  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }
  if (groups.length > SCALES.length + 1) {
    throw new ToolError(s.tooLarge, { detail: s.tooLargeDetail(MAX_WHOLE_DIGITS) });
  }
  const parts: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index] ?? 0;
    if (group === 0) continue;
    // British usage puts "and" before a final group under a hundred: "one thousand and five".
    if (index === 0 && and && group < 100 && parts.length > 0) parts.push(s.and);
    parts.push(underThousand(group, and));
    if (index > 0) parts.push(SCALES[index - 1] ?? '');
  }
  return parts.join(' ');
}

function ordinalOfWord(word: string): string {
  const irregular = IRREGULAR.get(word);
  if (irregular) return irregular;
  if (word.endsWith('y')) return word.slice(0, -1) + s.ordinalAfterY;
  return word + s.ordinalSuffix;
}

/** Turns cardinal words into the ordinal: "twenty-one" → "twenty-first". */
export function toOrdinal(words: string): string {
  const match = /^(.*?)([a-z]+)$/.exec(words);
  if (!match) return words;
  return `${match[1] ?? ''}${ordinalOfWord(match[2] ?? '')}`;
}

/** Reads decimal digits one at a time: "05" → "zero five". */
export function digitsToWords(digits: string): string {
  return [...digits].map((digit) => UNITS[Number(digit)] ?? '').join(' ');
}

export type SpellOptions = WordsOptions & { ordinal?: boolean };

/** Spells out a number written with digits, such as "-1,250.75". */
export function numberToWords(text: string, options: SpellOptions = {}): string {
  const { negative, whole, fraction } = parseNumber(text);
  const isZero = whole === 0n && /^0*$/.test(fraction);
  if (options.ordinal) {
    if (fraction !== '' && !/^0*$/.test(fraction)) {
      throw new ToolError(s.ordinalNeedsWhole, { detail: s.ordinalNeedsWholeDetail });
    }
    if (negative && !isZero) throw new ToolError(s.ordinalNotNegative);
    return toOrdinal(wholeToWords(whole, options));
  }
  const parts: string[] = [];
  if (negative && !isZero) parts.push(s.minus);
  parts.push(wholeToWords(whole, options));
  if (fraction !== '') parts.push(s.point, digitsToWords(fraction));
  return parts.join(' ');
}
