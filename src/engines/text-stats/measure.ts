import { forEachGrapheme, graphemeCount, hasSegmenter, type SegmentOptions } from './segment';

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

// Lookup table for ASCII 0..127 matching /^\s/u (1), /^\p{L}/u (2), /^\p{N}/u (3), /^\p{P}/u (4), else 0.
const ASCII_OTHER = 0;
const ASCII_WHITESPACE = 1;
const ASCII_LETTER = 2;
const ASCII_DIGIT = 3;
const ASCII_PUNCTUATION = 4;

const ASCII_CLASS = (() => {
  const table = new Uint8Array(128);
  table[9] = ASCII_WHITESPACE;
  table[10] = ASCII_WHITESPACE;
  table[11] = ASCII_WHITESPACE;
  table[12] = ASCII_WHITESPACE;
  table[13] = ASCII_WHITESPACE;
  table[32] = ASCII_WHITESPACE;
  for (let c = 65; c <= 90; c += 1) table[c] = ASCII_LETTER;
  for (let c = 97; c <= 122; c += 1) table[c] = ASCII_LETTER;
  for (let c = 48; c <= 57; c += 1) table[c] = ASCII_DIGIT;
  for (const c of [
    33, 34, 35, 37, 38, 39, 40, 41, 42, 44, 45, 46, 47, 58, 59, 63, 64, 91, 92, 93, 95, 123, 125,
  ]) {
    table[c] = ASCII_PUNCTUATION;
  }
  return table;
})();

export function characterStats(text: string, options: SegmentOptions = {}): CharacterStats {
  const len = text.length;
  if (len === 0) {
    return {
      characters: 0,
      withoutWhitespace: 0,
      whitespace: 0,
      letters: 0,
      digits: 0,
      punctuation: 0,
      other: 0,
      codePoints: 0,
      utf16Units: 0,
      utf8Bytes: 0,
    };
  }

  const useSegmenter = (options.segmenter ?? true) && hasSegmenter();
  let whitespace = 0;
  let letters = 0;
  let digits = 0;
  let punctuation = 0;
  let other = 0;
  let isAscii = true;

  // Single-pass ASCII fast path: among all 128x128 ASCII pairs, only CRLF combines in UAX #29.
  for (let i = 0; i < len; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0x80) {
      isAscii = false;
      break;
    }
    if (code === 13 && useSegmenter && i + 1 < len && text.charCodeAt(i + 1) === 10) {
      whitespace += 1;
      i += 1;
      continue;
    }
    const cls = ASCII_CLASS[code];
    if (cls === ASCII_LETTER) letters += 1;
    else if (cls === ASCII_WHITESPACE) whitespace += 1;
    else if (cls === ASCII_DIGIT) digits += 1;
    else if (cls === ASCII_PUNCTUATION) punctuation += 1;
    else other += 1;
  }

  if (isAscii) {
    const characters = whitespace + letters + digits + punctuation + other;
    return {
      characters,
      withoutWhitespace: characters - whitespace,
      whitespace,
      letters,
      digits,
      punctuation,
      other,
      codePoints: len,
      utf16Units: len,
      utf8Bytes: len,
    };
  }

  // Unicode fallback: compute UTF-8 bytes and code points in one charCode pass without allocations.
  let utf8Bytes = 0;
  let codePoints = 0;
  for (let i = 0; i < len; i += 1) {
    const unit = text.charCodeAt(i);
    codePoints += 1;
    if (unit < 0x80) utf8Bytes += 1;
    else if (unit < 0x800) utf8Bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < len) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        utf8Bytes += 4;
        i += 1;
      } else {
        utf8Bytes += 3;
      }
    } else utf8Bytes += 3;
  }

  let characters = 0;
  whitespace = 0;
  letters = 0;
  digits = 0;
  punctuation = 0;
  other = 0;

  forEachGrapheme(
    text,
    (grapheme) => {
      characters += 1;
      const first = grapheme.charCodeAt(0);
      if (first < 0x80) {
        // Anchored regexes classify any grapheme starting with ASCII by its first code unit.
        const cls = ASCII_CLASS[first];
        if (cls === ASCII_LETTER) letters += 1;
        else if (cls === ASCII_WHITESPACE) whitespace += 1;
        else if (cls === ASCII_DIGIT) digits += 1;
        else if (cls === ASCII_PUNCTUATION) punctuation += 1;
        else if (cls === ASCII_OTHER) other += 1;
      } else if (WHITESPACE.test(grapheme)) whitespace += 1;
      else if (LETTER.test(grapheme)) letters += 1;
      else if (DIGIT.test(grapheme)) digits += 1;
      else if (PUNCTUATION.test(grapheme)) punctuation += 1;
      else other += 1;
    },
    options,
  );

  return {
    characters,
    withoutWhitespace: characters - whitespace,
    whitespace,
    letters,
    digits,
    punctuation,
    other,
    codePoints,
    utf16Units: len,
    utf8Bytes,
  };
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
  const len = text.length;
  if (len === 0) {
    return {
      total: 0,
      nonEmpty: 0,
      blank: 0,
      longest: null,
      averageCharacters: 0,
      endsWithLineBreak: false,
      endings: { lf: 0, crlf: 0, cr: 0 },
    };
  }

  let total = 0;
  let blank = 0;
  let filledCharacters = 0;
  let lf = 0;
  let crlf = 0;
  let cr = 0;
  let longestNumber = 0;
  let longestChars = -1;
  let longestStart = 0;
  let longestEnd = 0;

  let lineStart = 0;
  let lineIsAscii = true;
  let lineHasNonSpace = false;

  for (let i = 0; i <= len; i += 1) {
    const code = i < len ? text.charCodeAt(i) : -1;
    if (code === -1 || code === 10 || code === 13) {
      total += 1;
      let characters: number;
      let isBlank: boolean;
      if (lineIsAscii) {
        characters = i - lineStart;
        isBlank = !lineHasNonSpace;
      } else {
        const line = text.slice(lineStart, i);
        characters = graphemeCount(line, options);
        isBlank = !line.trim();
      }
      if (isBlank) blank += 1;
      else filledCharacters += characters;
      if (characters > longestChars) {
        longestNumber = total;
        longestChars = characters;
        longestStart = lineStart;
        longestEnd = i;
      }
      if (code === 13) {
        if (i + 1 < len && text.charCodeAt(i + 1) === 10) {
          crlf += 1;
          i += 1;
        } else {
          cr += 1;
        }
      } else if (code === 10) {
        lf += 1;
      }
      lineStart = i + 1;
      lineIsAscii = true;
      lineHasNonSpace = false;
    } else if (code >= 0x80) {
      lineIsAscii = false;
    } else if (!lineHasNonSpace && ASCII_CLASS[code] !== ASCII_WHITESPACE) {
      lineHasNonSpace = true;
    }
  }

  const nonEmpty = total - blank;
  const lastCode = text.charCodeAt(len - 1);
  return {
    total,
    nonEmpty,
    blank,
    longest: {
      number: longestNumber,
      characters: longestChars,
      text: text.slice(longestStart, longestEnd),
    },
    averageCharacters: nonEmpty ? filledCharacters / nonEmpty : 0,
    endsWithLineBreak: lastCode === 10 || lastCode === 13,
    endings: { lf, crlf, cr },
  };
}

/** Seconds needed to get through `words` at `wordsPerMinute`. */
export function secondsFor(words: number, wordsPerMinute: number): number {
  if (!(wordsPerMinute > 0) || words <= 0) return 0;
  return (words / wordsPerMinute) * 60;
}
