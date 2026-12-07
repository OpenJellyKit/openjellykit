/** Splitting text into words, characters, sentences, paragraphs and lines. */

export type Span = { start: number; end: number };
export type WordToken = Span & { word: string };
export type SegmentOptions = {
  /**
   * Use the browser's language-aware segmenter. Defaults to whether one
   * exists; tests set it to false to exercise the fallback.
   */
  segmenter?: boolean;
};

type Granularity = 'word' | 'grapheme' | 'sentence';

const built = new Map<Granularity, Intl.Segmenter>();

export function hasSegmenter(): boolean {
  return typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
}

/** Building a segmenter costs far more than using one, so each is kept. */
function segmenterFor(granularity: Granularity): Intl.Segmenter {
  let segmenter = built.get(granularity);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(undefined, { granularity });
    built.set(granularity, segmenter);
  }
  return segmenter;
}

function segmenterWanted(options: SegmentOptions): boolean {
  return (options.segmenter ?? true) && hasSegmenter();
}

/** A single hyphen or apostrophe directly between two words keeps them one word. */
const JOINERS = new Set(['-', '‐', '‑', "'", '’']);

function isAsciiAlnum(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
}

/**
 * Single-pass ASCII fast path for wordTokens.
 * Returns null to fall back cleanly on non-ASCII or UAX #29 medial characters
 * (_, or ./:/,/; between alphanumerics in segmenter mode).
 */
function asciiWordTokens(text: string, useSegmenter: boolean): WordToken[] | null {
  const len = text.length;
  const tokens: WordToken[] = [];
  let i = 0;

  while (i < len) {
    const code = text.charCodeAt(i);
    if (code >= 0x80) return null;
    if (useSegmenter && code === 95) return null;
    if (!isAsciiAlnum(code)) {
      i += 1;
      continue;
    }

    const start = i;
    i += 1;
    for (;;) {
      while (i < len) {
        const c = text.charCodeAt(i);
        if (c >= 0x80) return null;
        if (isAsciiAlnum(c)) {
          i += 1;
          continue;
        }
        break;
      }
      if (i >= len) break;
      const sep = text.charCodeAt(i);
      if (sep >= 0x80) return null;
      if (useSegmenter && sep === 95) return null;
      if ((sep === 45 || sep === 39) && i + 1 < len) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0x80) return null;
        if (isAsciiAlnum(next)) {
          i += 2;
          continue;
        }
      }
      if (useSegmenter && (sep === 46 || sep === 58 || sep === 44 || sep === 59) && i + 1 < len) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0x80 || isAsciiAlnum(next)) return null;
      }
      break;
    }
    tokens.push({ start, end: i, word: text.slice(start, i) });
  }
  return tokens;
}

/** Words in reading order, with where each one sits in the text. */
export function wordTokens(text: string, options: SegmentOptions = {}): WordToken[] {
  if (!text) return [];
  const useSegmenter = segmenterWanted(options);
  const fast = asciiWordTokens(text, useSegmenter);
  if (fast) return fast;

  const tokens: WordToken[] = [];
  const add = (start: number, end: number) => {
    const last = tokens[tokens.length - 1];
    if (last && start - last.end === 1 && JOINERS.has(text.charAt(last.end))) {
      last.end = end;
    } else {
      tokens.push({ start, end, word: '' });
    }
  };
  if (useSegmenter) {
    for (const part of segmenterFor('word').segment(text)) {
      if (part.isWordLike) add(part.index, part.index + part.segment.length);
    }
  } else {
    for (const match of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      add(match.index, match.index + match[0].length);
    }
  }
  for (const token of tokens) token.word = text.slice(token.start, token.end);
  return tokens;
}

/** Calls `visit` with each user-perceived character (grapheme cluster). */
export function forEachGrapheme(
  text: string,
  visit: (grapheme: string) => void,
  options: SegmentOptions = {},
): void {
  if (segmenterWanted(options)) {
    for (const part of segmenterFor('grapheme').segment(text)) visit(part.segment);
  } else {
    for (const point of text) visit(point);
  }
}

/** Characters as a reader counts them: an emoji or an accented letter is one. */
export function graphemeCount(text: string, options: SegmentOptions = {}): number {
  const len = text.length;
  if (len === 0) return 0;
  const useSegmenter = segmenterWanted(options);
  let crlfCount = 0;
  let isAscii = true;
  for (let i = 0; i < len; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0x80) {
      isAscii = false;
      break;
    }
    if (code === 13 && useSegmenter && i + 1 < len && text.charCodeAt(i + 1) === 10) {
      crlfCount += 1;
      i += 1;
    }
  }
  if (isAscii) return len - crlfCount;

  let count = 0;
  if (useSegmenter) {
    for (const _ of segmenterFor('grapheme').segment(text)) count += 1;
    return count;
  }
  for (let i = 0; i < len; i += 1) {
    count += 1;
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i += 1;
    }
  }
  return count;
}

const HAS_CONTENT = /[\p{L}\p{N}]/u;

/**
 * A line break followed by a lower-case letter continues a sentence that was
 * wrapped by hand. The segmenter treats every line break as the end of a
 * sentence, so those breaks are read as spaces. Each character is replaced by
 * one space, so positions stay valid.
 */
function unwrap(text: string): string {
  return text.replace(/\r?\n(?=[ \t]*\p{Ll})/gu, (match) => ' '.repeat(match.length));
}

/** Sentences, as spans of the text. Pieces without a letter or digit are dropped. */
export function sentenceSpans(text: string, options: SegmentOptions = {}): Span[] {
  const spans: Span[] = [];
  const keep = (start: number, end: number) => {
    const piece = text.slice(start, end);
    if (!HAS_CONTENT.test(piece)) return;
    const leading = piece.length - piece.trimStart().length;
    const trailing = piece.length - piece.trimEnd().length;
    spans.push({ start: start + leading, end: end - trailing });
  };
  const flat = unwrap(text);
  if (segmenterWanted(options)) {
    for (const part of segmenterFor('sentence').segment(flat)) {
      keep(part.index, part.index + part.segment.length);
    }
    return spans;
  }
  let start = 0;
  for (const match of flat.matchAll(/[.!?…]+["'”’)\]]*(?=\s|$)|\r\n|\r|\n/gu)) {
    const end = match.index + match[0].length;
    keep(start, end);
    start = end;
  }
  keep(start, flat.length);
  return spans;
}

/** Paragraphs: blocks of text separated by at least one blank line. */
export function paragraphSpans(text: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  const keep = (from: number, to: number) => {
    const piece = text.slice(from, to);
    if (!piece.trim()) return;
    const leading = piece.length - piece.trimStart().length;
    const trailing = piece.length - piece.trimEnd().length;
    spans.push({ start: from + leading, end: to - trailing });
  };
  for (const match of text.matchAll(/(?:\r\n|\r|\n)(?:[^\S\r\n]*(?:\r\n|\r|\n))+/g)) {
    keep(start, match.index);
    start = match.index + match[0].length;
  }
  keep(start, text.length);
  return spans;
}

/** How many of `tokens` fall inside each span. Both must be in text order. */
export function tokensPerSpan(spans: readonly Span[], tokens: readonly Span[]): number[] {
  const counts = spans.map(() => 0);
  let index = 0;
  for (let which = 0; which < spans.length; which += 1) {
    const span = spans[which]!;
    while (index < tokens.length && tokens[index]!.end <= span.start) index += 1;
    let count = 0;
    while (index < tokens.length && tokens[index]!.start < span.end) {
      count += 1;
      index += 1;
    }
    counts[which] = count;
  }
  return counts;
}

/**
 * Lines, split at every kind of line ending (LF, CRLF and the old CR). A text
 * that ends with a line break has an empty last line, as in a text editor.
 */
export function splitLines(text: string): string[] {
  if (!text) return [];
  return text.split(/\r\n|\r|\n/);
}
