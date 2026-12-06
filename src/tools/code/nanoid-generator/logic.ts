import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const UPPER = code`ABCDEFGHIJKLMNOPQRSTUVWXYZ`;
const LOWER = code`abcdefghijklmnopqrstuvwxyz`;
const DIGITS = code`0123456789`;
const LOOK_ALIKES = new Set(Array.from(code`0Oo1Il`));

export const ALPHABETS: Readonly<Record<Exclude<Options['alphabet'], 'custom'>, string>> = {
  urlSafe: UPPER + LOWER + DIGITS + code`_-`,
  alphanumeric: UPPER + LOWER + DIGITS,
  lowercase: LOWER + DIGITS,
  hex: DIGITS + code`abcdef`,
  digits: DIGITS,
  unambiguous: Array.from(UPPER + LOWER + DIGITS)
    .filter((char) => !LOOK_ALIKES.has(char))
    .join(''),
};

export const MIN_LENGTH = 2;
export const MAX_LENGTH = 256;
export const MAX_ALPHABET = 1024;

/** Splits typed text into the characters a person sees, so 👍🏽 or e + accent stays whole. */
function visibleCharacters(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/** The characters an ID is drawn from, one entry per visible character. */
export function alphabetFor(options: Pick<Options, 'alphabet' | 'custom'>): string[] {
  if (options.alphabet !== 'custom') return Array.from(ALPHABETS[options.alphabet]);
  const chars = visibleCharacters(options.custom);
  if (chars.length > MAX_ALPHABET) throw new ToolError(s.alphabetTooLong(MAX_ALPHABET));
  const seen = new Set<string>();
  for (const char of chars) {
    if (seen.has(char)) {
      throw new ToolError(s.duplicateCharacter(char), { detail: s.duplicateDetail });
    }
    seen.add(char);
  }
  if (chars.length < 2) throw new ToolError(s.alphabetTooShort);
  return chars;
}

function checkLength(length: number): number {
  if (!Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new ToolError(s.lengthOutOfRange(MIN_LENGTH, MAX_LENGTH));
  }
  return length;
}

/** A function returning a uniformly random integer in [0, maxExclusive). */
export type RandomInt = (maxExclusive: number) => number;

/** Uniform integers from the cryptographic generator, redrawing values that would bias them. */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < limit) return value % maxExclusive;
  }
};

export function generateId(options: Options, random: RandomInt = secureRandomInt): string {
  const length = checkLength(options.length);
  const chars = alphabetFor(options);
  let id = '';
  for (let index = 0; index < length; index += 1) id += chars[random(chars.length)] ?? '';
  return id;
}

/** log10 of the number of different IDs. */
export function log10Space(size: number, length: number): number {
  return length * Math.log10(size);
}

/** Below this many possible IDs the odds are worked out exactly rather than estimated. */
const EXACT_BELOW_LOG10 = 14;
const ONE_PERCENT = 0.01;

/**
 * How many IDs can be made before the chance that any two are equal reaches `probability`, as a
 * log10. Small spaces are counted exactly; large ones use the birthday bound
 * n ≈ √(2N·ln(1/(1−p))), whose error there is far below the precision shown.
 */
export function log10IdsForProbability(log10N: number, probability = ONE_PERCENT): number {
  if (log10N < EXACT_BELOW_LOG10) {
    const space = 10 ** log10N;
    let logNoRepeat = 0;
    const target = Math.log1p(-probability);
    for (let count = 1; ; count += 1) {
      // Adding ID number count + 1 must avoid the count already made.
      logNoRepeat += Math.log1p(-count / space);
      if (logNoRepeat <= target || count >= space) return Math.log10(count + 1);
    }
  }
  return 0.5 * (Math.log10(2) + log10N + Math.log10(-Math.log1p(-probability)));
}

/** The chance that at least two of `count` random IDs are equal. */
export function repeatProbability(log10N: number, count: number): number {
  if (count < 2) return 0;
  if (log10N < Math.log10(count)) return 1;
  const space = 10 ** log10N;
  if (count <= 1_000_000 && log10N < EXACT_BELOW_LOG10) {
    let logNoRepeat = 0;
    for (let made = 1; made < count; made += 1) logNoRepeat += Math.log1p(-made / space);
    return -Math.expm1(logNoRepeat);
  }
  // ln of the pairs over the space, kept in logs so 64^256 never overflows.
  const lnPairsOverSpace = Math.log(count) + Math.log(count - 1) - Math.log(2) - log10N * Math.LN10;
  return -Math.expm1(-Math.exp(lnPairsOverSpace));
}

function scientific(log10Value: number): string {
  let exponent = Math.floor(log10Value);
  let mantissa = Number((10 ** (log10Value - exponent)).toPrecision(2));
  if (mantissa >= 10) {
    mantissa /= 10;
    exponent += 1;
  }
  return s.scientific(formatNumber(mantissa, 1), exponent);
}

export function formatCount(log10Value: number): string {
  if (log10Value < 15) return formatNumber(Math.round(10 ** log10Value), 0);
  return scientific(log10Value);
}

export function formatProbability(probability: number): string {
  if (probability >= 0.9999995) return s.certain;
  if (probability >= 0.001) {
    return s.percent(formatNumber(Number((probability * 100).toPrecision(2)), 2));
  }
  if (probability === 0) return s.percent('0');
  return s.percent(scientific(Math.log10(probability * 100)));
}

export function collisionReadout(options: Options): Readout {
  const length = checkLength(options.length);
  const size = alphabetFor(options).length;
  const log10N = log10Space(size, length);
  const bits = length * Math.log2(size);
  return {
    sections: [
      {
        kind: 'rows',
        title: s.collisionTitle,
        rows: [
          {
            label: s.entropy,
            value: s.bits(formatNumber(bits, 1)),
            hint: s.combinations(formatCount(log10N), size),
          },
          {
            label: s.forOnePercent,
            value: s.about(formatCount(log10IdsForProbability(log10N))),
            hint: s.forOnePercentHint,
          },
          { label: s.atMillion, value: formatProbability(repeatProbability(log10N, 1e6)) },
          { label: s.atBillion, value: formatProbability(repeatProbability(log10N, 1e9)) },
        ],
      },
    ],
  };
}
