import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

// Latin letters that Unicode does not decompose into a base letter plus an
// accent, so normalisation alone would leave them in place (or, in ASCII mode,
// drop them). Each maps to its usual plain-letter spelling.
const LATIN_EXTRAS: Readonly<Record<string, string>> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ø: 'o',
  Ø: 'O',
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  þ: 'th',
  Þ: 'TH',
  ł: 'l',
  Ł: 'L',
  ı: 'i',
  ħ: 'h',
  Ħ: 'H',
  ŧ: 't',
  Ŧ: 'T',
  ŋ: 'ng',
  Ŋ: 'NG',
};
const LATIN_EXTRA = new RegExp(`[${Object.keys(LATIN_EXTRAS).join('')}]`, 'gu');
// Marks sitting on a Latin letter are accents to remove; marks on other
// scripts (Devanagari vowel signs, Arabic vowels) are part of the word.
const LATIN_ACCENTS = /(\p{Script=Latin})\p{M}+/gu;
// An apostrophe joins a contraction: "Don't" is one word, not "don-t".
const APOSTROPHES = /['’ʼ]/g;
const ASCII_WORD = /[A-Za-z0-9]+/g;
const ANY_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu;
const LATIN_LETTERS = /\p{Script=Latin}/gu;
const LETTER = /\p{L}/u;

const SEPARATORS: Record<Options['separator'], string> = { hyphen: '-', underscore: '_' };

/**
 * Cuts a slug to `max` characters without leaving half a word, unless the
 * first word alone is longer than that.
 */
export function truncateSlug(slug: string, max: number, separator: string): string {
  const chars = [...slug];
  if (max <= 0 || chars.length <= max) return slug;
  const cut = chars.slice(0, max).join('');
  const nextChar = chars[max];
  if (nextChar === separator) return cut;
  const lastBreak = cut.lastIndexOf(separator);
  if (lastBreak <= 0) return cut;
  return cut.slice(0, lastBreak);
}

/** Makes one slug from one line of text. */
export function slugify(line: string, options: Options): string {
  const plain = line
    .replace(LATIN_EXTRA, (letter) => LATIN_EXTRAS[letter] ?? letter)
    .normalize('NFKD')
    .replace(LATIN_ACCENTS, '$1')
    .normalize('NFC')
    .replace(APOSTROPHES, '');
  const cased = options.lowercase ? plain.toLowerCase() : plain;
  const words = cased.match(options.asciiOnly ? ASCII_WORD : ANY_WORD) ?? [];
  const separator = SEPARATORS[options.separator];
  const max = Math.max(0, Math.floor(options.maxLength));
  return truncateSlug(words.join(separator), max, separator);
}

/** One slug per line; empty lines stay empty. */
export function generateSlugs(input: string, options: Options): string {
  const slugs = input.split(/\r?\n/).map((line) => slugify(line, options));
  if (options.asciiOnly && slugs.every((slug) => slug === '') && hasNonLatinLetter(input)) {
    throw new ToolError(s.nothingLeft, { detail: s.nothingLeftDetail });
  }
  return slugs.join('\n');
}

function hasNonLatinLetter(text: string): boolean {
  return LETTER.test(text.replace(LATIN_LETTERS, ''));
}
