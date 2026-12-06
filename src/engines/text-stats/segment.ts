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

/** Words in reading order, with where each one sits in the text. */
export function wordTokens(text: string, options: SegmentOptions = {}): WordToken[] {
  const tokens: WordToken[] = [];
  const add = (start: number, end: number) => {
    const last = tokens[tokens.length - 1];
    if (last && start - last.end === 1 && JOINERS.has(text.charAt(last.end))) {
      last.end = end;
    } else {
      tokens.push({ start, end, word: '' });
    }
  };
  if (segmenterWanted(options)) {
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
  if (!text) return 0;
  let count = 0;
  if (segmenterWanted(options)) {
    for (const _ of segmenterFor('grapheme').segment(text)) count += 1;
    return count;
  }
  for (const _ of text) count += 1;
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
