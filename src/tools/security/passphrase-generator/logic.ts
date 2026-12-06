import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { MAX_WORDS, MIN_WORDS, type Options } from './options';
import { s } from './strings';

/** How many words ./words holds, known without loading it (a test keeps the two equal). */
export const LIST_SIZE = 1803;

/** A uniform random integer from 0 to max - 1. */
export type RandomInt = (maxExclusive: number) => number;

/** Rejection sampling over 32-bit values, so no word is more likely than another. */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < limit) return value % maxExclusive;
  }
};

const SEPARATORS: Record<Options['separator'], string> = {
  hyphen: code`-`,
  space: code` `,
  period: code`.`,
  underscore: code`_`,
  none: '',
};

function wordCount(options: Options): number {
  const count = Math.round(options.words);
  if (!(count >= MIN_WORDS && count <= MAX_WORDS)) {
    throw new ToolError(s.wordCount(MIN_WORDS, MAX_WORDS));
  }
  return count;
}

function capitalize(word: string, style: Options['capitalization']): string {
  if (style === 'upper') return word.toUpperCase();
  if (style === 'title') return word.charAt(0).toUpperCase() + word.slice(1);
  return word;
}

/** Builds a passphrase from a word list. Synchronous and deterministic for a given `random`. */
export function buildPassphrase(
  list: readonly string[],
  options: Options,
  random: RandomInt = secureRandomInt,
): string {
  const count = wordCount(options);
  const words = Array.from({ length: count }, () =>
    capitalize(list[random(list.length)] ?? '', options.capitalization),
  );
  if (options.digit) {
    const at = random(count);
    words[at] = `${words[at] ?? ''}${random(10)}`;
  }
  return words.join(SEPARATORS[options.separator]);
}

/** Loads the word list on first use and builds a passphrase. */
export async function generatePassphrase(
  options: Options,
  random: RandomInt = secureRandomInt,
): Promise<string> {
  const { WORDS } = await import('./words');
  return buildPassphrase(WORDS, options, random);
}

/**
 * Entropy in bits of a passphrase made with these options from a list this
 * size: the words, plus which word gets the digit and which digit it is.
 */
export function entropyBits(options: Options, listSize: number): number {
  const count = wordCount(options);
  const words = count * Math.log2(listSize);
  return options.digit ? words + Math.log2(count * 10) : words;
}

export type Strength = 'weak' | 'fair' | 'strong' | 'veryStrong';

/** Bands for an attacker who knows the list and the options and guesses offline. */
export function strengthOf(bits: number): Strength {
  if (bits < 45) return 'weak';
  if (bits < 60) return 'fair';
  if (bits < 80) return 'strong';
  return 'veryStrong';
}
