/**
 * Text-case engine: finds the words in a phrase or an identifier and joins
 * them again in a delimited naming style (dot.case, path/case and the like).
 *
 * Used by text/case-converter for its dot.case and path/case styles. Pure and synchronous; every
 * pattern here runs in linear time, so a pasted multi-megabyte list is safe.
 */

/** How the letters of each word are cased when the words are joined. */
export type LetterCase = 'lower' | 'upper' | 'keep';

// Apostrophes join a contraction ("don't" is one word), so they are removed
// rather than treated as a break.
const APOSTROPHES = /['’]/g;
// A small letter or digit (with any marks on it) followed by a capital: fooBar.
const LOWER_TO_UPPER = /([\p{Ll}\p{N}]\p{M}*)(?=\p{Lu})/gu;
// The last capital of an acronym that runs into a word starts that word:
// HTTPResponse -> HTTP Response. Found by looking ahead from each capital, so a
// long run of capitals costs linear time.
const ACRONYM_END = /(\p{Lu}\p{M}*)(?=\p{Lu}\p{M}*\p{Ll})/gu;
// A word starts with a letter or digit; combining marks (decomposed accents,
// Indic and Thai vowel signs) belong to it but cannot start one.
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu;

/**
 * Splits text into words at anything that is not a letter, mark or digit, at
 * small-to-capital steps and at the end of an acronym. Line breaks are
 * ordinary separators here; split lines first to keep them.
 */
export function splitWords(text: string): string[] {
  const marked = text
    .replace(APOSTROPHES, '')
    .replace(LOWER_TO_UPPER, '$1 ')
    .replace(ACRONYM_END, '$1 ');
  return marked.match(WORD) ?? [];
}

function applyCase(word: string, letterCase: LetterCase): string {
  switch (letterCase) {
    case 'lower':
      return word.toLocaleLowerCase();
    case 'upper':
      return word.toLocaleUpperCase();
    case 'keep':
      return word;
  }
}

/** Joins the words of `text` with `separator`, each cased as asked. */
export function toDelimited(text: string, separator: string, letterCase: LetterCase): string {
  return splitWords(text)
    .map((word) => applyCase(word, letterCase))
    .join(separator);
}

/**
 * Converts every line on its own, so a pasted list of names stays a list.
 * Accepts \n and \r\n line ends and writes \n.
 */
export function toDelimitedLines(text: string, separator: string, letterCase: LetterCase): string {
  return text
    .split(/\r?\n/)
    .map((line) => toDelimited(line, separator, letterCase))
    .join('\n');
}
