import {
  pickOne,
  randomIntBetween,
  secureRandomBelow,
  type RandomBelow,
} from '@/engines/random-draw';
import { s } from './strings';

export type NameOptions = {
  kind: 'full' | 'first' | 'last' | 'username';
  length: 'short' | 'medium' | 'long';
  separator: 'none' | 'dot' | 'underscore';
  digits: boolean;
};

/*
 * Names are assembled from sound pieces rather than drawn from a list of real
 * names, so every result is invented. The pieces follow simple English
 * spelling: a name starts with any onset, inner syllables use single
 * consonants so no unpronounceable clusters form, and only the end takes a coda.
 */
const FIRST_ONSETS = [
  '',
  '',
  'b',
  'br',
  'c',
  'ch',
  'd',
  'dr',
  'f',
  'g',
  'gr',
  'h',
  'j',
  'k',
  'l',
  'm',
  'n',
  'p',
  'r',
  's',
  'sh',
  'st',
  't',
  'th',
  'tr',
  'v',
  'w',
  'z',
] as const;
const INNER_ONSETS = [
  'b',
  'd',
  'f',
  'g',
  'k',
  'l',
  'm',
  'n',
  'p',
  'r',
  's',
  't',
  'v',
  'z',
] as const;
const VOWELS = ['a', 'a', 'e', 'e', 'i', 'o', 'o', 'u', 'ai', 'ea', 'ia', 'io', 'y'] as const;
const CODAS = ['', '', '', 'n', 'n', 'r', 'l', 's', 'm', 'th', 'nd', 'x', 'ck'] as const;
/** Word-forming endings of surnames: places, trades and features, not names. */
const SURNAME_ENDINGS = [
  '',
  'son',
  'ton',
  'ford',
  'well',
  'wood',
  'ley',
  'field',
  'more',
  'by',
  'dale',
  'worth',
  'hart',
  'brook',
  'er',
  'stead',
  'ridge',
  'croft',
  'man',
  'holt',
] as const;

const SYLLABLES: Record<NameOptions['length'], [number, number]> = {
  short: [1, 2],
  medium: [2, 2],
  long: [3, 4],
};

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** A run of syllables: "rasel", "tiamo", "brendix". Always lowercase. */
export function syllables(count: number, random: RandomBelow): string {
  let word = pickOne(FIRST_ONSETS, random) + pickOne(VOWELS, random);
  for (let i = 1; i < count; i++) word += pickOne(INNER_ONSETS, random) + pickOne(VOWELS, random);
  word += pickOne(CODAS, random);
  // A lone vowel such as "a" or "y" is not much of a name.
  return word.length < 3 ? word + pickOne(INNER_ONSETS, random) + pickOne(VOWELS, random) : word;
}

export function firstName(
  length: NameOptions['length'],
  random: RandomBelow = secureRandomBelow,
): string {
  const [min, max] = SYLLABLES[length];
  return capitalize(syllables(randomIntBetween(min, max, random), random));
}

export function lastName(
  length: NameOptions['length'],
  random: RandomBelow = secureRandomBelow,
): string {
  const [min, max] = SYLLABLES[length];
  const ending = pickOne(SURNAME_ENDINGS, random);
  // The ending counts as a syllable, so the root is one shorter when there is one.
  const rootSyllables = Math.max(1, randomIntBetween(min, max, random) - (ending ? 1 : 0));
  return capitalize(syllables(rootSyllables, random) + ending);
}

const JOINERS = { none: '', dot: '.', underscore: '_' } as const;

export function username(options: NameOptions, random: RandomBelow = secureRandomBelow): string {
  const parts = [firstName(options.length, random), lastName(options.length, random)].map((part) =>
    part.toLowerCase(),
  );
  // Half the time only the initial of the first part, as in "jdoe".
  const first = random(2) === 0 ? (parts[0] ?? '').charAt(0) : (parts[0] ?? '');
  const name = first + JOINERS[options.separator] + (parts[1] ?? '');
  return options.digits ? name + String(randomIntBetween(10, 9999, random)) : name;
}

/*
 * Random syllables can spell a swear word or slur ("f" + "u" + "ck"), which
 * has no place in test data or a mock-up. Results containing one are redrawn.
 */
const UNFORTUNATE = [
  'fuck',
  'fuk',
  'cock',
  'dick',
  'cunt',
  'shit',
  'twat',
  'wank',
  'piss',
  'rape',
  'nazi',
  'nig',
  'kike',
  'fag',
  'slut',
  'whore',
  'penis',
  'anus',
  'tits',
  'porn',
  'sex',
] as const;

export function isUnfortunate(name: string): boolean {
  const letters = name.toLowerCase().replace(/[^a-z]/g, '');
  return UNFORTUNATE.some((word) => letters.includes(word));
}

export function generateName(
  options: NameOptions,
  random: RandomBelow = secureRandomBelow,
): string {
  for (;;) {
    const name = drawName(options, random);
    if (!isUnfortunate(name)) return name;
  }
}

function drawName(options: NameOptions, random: RandomBelow): string {
  switch (options.kind) {
    case 'first':
      return firstName(options.length, random);
    case 'last':
      return lastName(options.length, random);
    case 'username':
      return username(options, random);
    case 'full':
      return s.fullName(firstName(options.length, random), lastName(options.length, random));
  }
}
