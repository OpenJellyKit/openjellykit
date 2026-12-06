import { forEachGrapheme, graphemeCount, splitLines, type SegmentOptions } from './segment';

export type CharacterStats = {
  /** User-perceived characters (grapheme clusters). */
  characters: number;
  /** Characters that are not whitespace. */
  withoutWhitespace: number;
  whitespace: number;
  letters: number;
  digits: number;
  punctuation: number;
  /** Everything else: emoji, symbols, marks standing alone, control characters. */
  other: number;
  /** Unicode code points. */
  codePoints: number;
  /** UTF-16 code units: what JavaScript's `length` and many databases count. */
  utf16Units: number;
  utf8Bytes: number;
};

const WHITESPACE = /^\s/u;
const LETTER = /^\p{L}/u;
const DIGIT = /^\p{N}/u;
const PUNCTUATION = /^\p{P}/u;

/** UTF-8 size, counted without building the encoded bytes. */
function utf8Size(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 3;
      }
    } else bytes += 3;
  }
  return bytes;
}

export function characterStats(text: string, options: SegmentOptions = {}): CharacterStats {
  const stats: CharacterStats = {
    characters: 0,
    withoutWhitespace: 0,
    whitespace: 0,
    letters: 0,
    digits: 0,
    punctuation: 0,
    other: 0,
    codePoints: 0,
    utf16Units: text.length,
    utf8Bytes: utf8Size(text),
  };
  for (const _ of text) stats.codePoints += 1;
  forEachGrapheme(
    text,
    (grapheme) => {
      stats.characters += 1;
      if (WHITESPACE.test(grapheme)) stats.whitespace += 1;
      else if (LETTER.test(grapheme)) stats.letters += 1;
      else if (DIGIT.test(grapheme)) stats.digits += 1;
      else if (PUNCTUATION.test(grapheme)) stats.punctuation += 1;
      else stats.other += 1;
    },
    options,
  );
  stats.withoutWhitespace = stats.characters - stats.whitespace;
  return stats;
}

export type LineStats = {
  total: number;
  nonEmpty: number;
  /** Empty lines and lines holding only spaces or tabs. */
  blank: number;
  /** The longest line by characters; the first one when several tie. */
  longest: { number: number; characters: number; text: string } | null;
  /** Mean characters per non-blank line. */
  averageCharacters: number;
  endsWithLineBreak: boolean;
  endings: { lf: number; crlf: number; cr: number };
};

export function lineStats(text: string, options: SegmentOptions = {}): LineStats {
  const lines = splitLines(text);
  let blank = 0;
  let longest: LineStats['longest'] = null;
  let filledCharacters = 0;
  for (const [index, line] of lines.entries()) {
    const characters = graphemeCount(line, options);
    if (!line.trim()) blank += 1;
    else filledCharacters += characters;
    if (!longest || characters > longest.characters) {
      longest = { number: index + 1, characters, text: line };
    }
  }
  const crlf = text.match(/\r\n/g)?.length ?? 0;
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf;
  const cr = (text.match(/\r/g)?.length ?? 0) - crlf;
  const nonEmpty = lines.length - blank;
  return {
    total: lines.length,
    nonEmpty,
    blank,
    longest,
    averageCharacters: nonEmpty ? filledCharacters / nonEmpty : 0,
    endsWithLineBreak: /[\r\n]$/.test(text),
    endings: { lf, crlf, cr },
  };
}

/** Seconds needed to get through `words` at `wordsPerMinute`. */
export function secondsFor(words: number, wordsPerMinute: number): number {
  if (!(wordsPerMinute > 0) || words <= 0) return 0;
  return (words / wordsPerMinute) * 60;
}
