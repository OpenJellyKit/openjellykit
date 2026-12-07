import { toDelimitedLines } from '@/engines/text-case';
import { s } from './strings';

export type CaseStyle =
  | 'sentence'
  | 'lower'
  | 'upper'
  | 'title'
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab'
  | 'constant'
  | 'dot'
  | 'path';

export const CASE_LABELS: Record<CaseStyle, string> = {
  sentence: s.sentenceCase,
  lower: 'lowercase',
  upper: 'UPPERCASE',
  title: s.titleCase,
  camel: 'camelCase',
  pascal: s.pascalcase,
  snake: 'snake_case',
  kebab: 'kebab-case',
  constant: 'CONSTANT_CASE',
  dot: 'dot.case',
  path: 'path/case',
};

const SMALL_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'but',
  'or',
  'nor',
  'for',
  'so',
  'yet',
  'as',
  'at',
  'by',
  'in',
  'of',
  'on',
  'per',
  'to',
  'via',
  'vs',
]);

/**
 * Splits a phrase or identifier into words: at anything that is not a letter,
 * digit or apostrophe, at lower-to-upper steps (fooBar), and before the last
 * capital of an acronym that runs into a word (HTTPResponse).
 *
 * Combining marks (`\p{M}`) belong to the letter before them. Decomposed
 * accents, and the vowel signs of Devanagari, Thai and many other scripts, are
 * marks: treating them as separators would cut words apart and drop the marks.
 * A word still has to start with a letter or digit, so a mark with nothing to
 * sit on (the variation selector after an emoji, say) is left out.
 */
export function splitWords(text: string): string[] {
  const spaced = text
    .replace(/[’']/g, '')
    .replace(/((?:\p{Ll}|\p{N})\p{M}*)(\p{Lu})/gu, '$1 $2')
    // The acronym boundary is found by looking ahead from each capital, not by
    // matching the whole run of capitals and backing off, which took quadratic
    // time on a long run.
    .replace(/(\p{Lu}\p{M}*)(?=\p{Lu}\p{M}*\p{Ll})/gu, '$1 ');
  return spaced.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu) ?? [];
}

function capitalise(word: string): string {
  const [first = '', ...rest] = [...word];
  return first.toLocaleUpperCase() + rest.join('').toLocaleLowerCase();
}

// The pronoun "i" as a whole word. `\b` knows only ASCII letters, so it would
// find a word boundary inside "și" or "kişi" and capitalise their last letter.
const PRONOUN_I = /i(?=$|[\s,.!?;:'’])/gu;
const WORD_BEFORE_I = /^[\p{L}\p{M}\p{N}_]$/u;

function precedingChar(text: string, offset: number): string {
  if (offset <= 0) return '';
  const unit = text.charCodeAt(offset - 1);
  if (unit >= 0xdc00 && unit <= 0xdfff && offset >= 2) {
    const high = text.charCodeAt(offset - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.slice(offset - 2, offset);
  }
  return text.charAt(offset - 1);
}

/** Capitalises the first letter of each sentence and lowercases the rest. */
export function sentenceCase(text: string): string {
  const lower = text.toLocaleLowerCase();
  return lower
    .replace(
      /(^|[.!?…]\s+|\n\s*)(\p{L})/gu,
      (_match, lead: string, letter: string) => lead + letter.toLocaleUpperCase(),
    )
    .replace(PRONOUN_I, (match, offset: number, source: string) =>
      WORD_BEFORE_I.test(precedingChar(source, offset)) ? match : 'I',
    );
}

const TITLE_WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}'’]*/gu;

/** Headline-style capitalisation, line by line. */
export function titleCase(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const words = [...line.matchAll(TITLE_WORD)];
      const last = words.length - 1;
      let result = '';
      let end = 0;
      words.forEach((match, index) => {
        const word = match[0];
        // Only the text since the previous word can hold the colon or dash, so
        // that is all that is looked at: testing the whole line up to each word
        // made a long line take quadratic time.
        const gap = line.slice(end, match.index);
        const afterColon = /[:—–]\s*$/.test(gap);
        const lower = word.toLocaleLowerCase();
        const small = index !== 0 && index !== last && !afterColon && SMALL_WORDS.has(lower);
        result += gap + (small ? lower : capitalise(word));
        end = match.index + word.length;
      });
      return result + line.slice(end);
    })
    .join('\n');
}

function identifier(
  line: string,
  style: 'camel' | 'pascal' | 'snake' | 'kebab' | 'constant',
): string {
  const words = splitWords(line);
  if (words.length === 0) return '';
  switch (style) {
    case 'camel':
      return words
        .map((word, index) => (index === 0 ? word.toLocaleLowerCase() : capitalise(word)))
        .join('');
    case 'pascal':
      return words.map(capitalise).join('');
    case 'snake':
      return words.map((word) => word.toLocaleLowerCase()).join('_');
    case 'kebab':
      return words.map((word) => word.toLocaleLowerCase()).join('-');
    case 'constant':
      return words.map((word) => word.toLocaleUpperCase()).join('_');
  }
}

export function convertCase(text: string, style: CaseStyle): string {
  switch (style) {
    case 'lower':
      return text.toLocaleLowerCase();
    case 'upper':
      return text.toLocaleUpperCase();
    case 'sentence':
      return sentenceCase(text);
    case 'title':
      return titleCase(text);
    // The delimited styles are the text-case engine's: the same words as the identifier styles
    // below, lowercased and joined, one name a line.
    case 'dot':
      return toDelimitedLines(text, '.', 'lower');
    case 'path':
      return toDelimitedLines(text, '/', 'lower');
    default:
      // Identifier styles treat every line as one name, so lists convert cleanly.
      return text
        .split('\n')
        .map((line) => identifier(line, style))
        .join('\n');
  }
}
