import {
  entropyBits,
  randomString,
  secureRandomInt,
  type RandomInt,
} from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { MAX_LENGTH, MIN_LENGTH } from './limits';
import type { Options } from './options';
import { s } from './strings';

export { MAX_LENGTH, MIN_LENGTH };

// Lower case without 0, 1, i, l and o: nothing that reads as something else on paper.
const ALPHABETS: Record<Options['format'], readonly string[]> = {
  digits: [...'0123456789'],
  letters: [...'abcdefghjkmnpqrstuvwxyz23456789'],
  hex: [...'0123456789abcdef'],
};

export function alphabetOf(format: Options['format']): readonly string[] {
  return ALPHABETS[format];
}

/** Splits a raw code into the chosen groups. */
export function groupCode(raw: string, options: Pick<Options, 'grouping' | 'separator'>): string {
  const size =
    options.grouping === 'halves'
      ? Math.ceil(raw.length / 2)
      : options.grouping === 'fours'
        ? 4
        : options.grouping === 'fives'
          ? 5
          : raw.length;
  const groups: string[] = [];
  for (let index = 0; index < raw.length; index += size)
    groups.push(raw.slice(index, index + size));
  return groups.join(options.separator === 'space' ? ' ' : '-');
}

// A repeat among 100 codes is already rare; the cap only guards against a broken source.
const MAX_DRAWS = 1000;

/**
 * One backup code. `taken` holds the raw codes already in this set: a repeat is
 * drawn again, so no two codes in one set are the same.
 */
export function generateCode(
  options: Options,
  taken: Set<string> = new Set(),
  random: RandomInt = secureRandomInt,
): string {
  const { length, format } = options;
  if (!Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new ToolError(s.chooseLength(MIN_LENGTH, MAX_LENGTH));
  }
  for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
    const raw = randomString(ALPHABETS[format], length, random);
    if (taken.has(raw)) continue;
    taken.add(raw);
    return options.grouping === 'none' ? raw : groupCode(raw, options);
  }
  throw new Error('The random source kept repeating itself.');
}

/** The sentence on how strong each code is. */
export function describeStrength(options: Pick<Options, 'format' | 'length'>): string {
  return s.strength(formatNumber(entropyBits(ALPHABETS[options.format].length, options.length), 0));
}
