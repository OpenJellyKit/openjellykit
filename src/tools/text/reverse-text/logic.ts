import type { Options } from './options';

const CR = 13;
const LF = 10;

let segmenter: Intl.Segmenter | null | undefined;

function graphemeSegmenter(): Intl.Segmenter | null {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  return segmenter;
}

function isAscii(code: number): boolean {
  return code < 0x80;
}

/**
 * The text as user-perceived characters (grapheme clusters), so an emoji with
 * a skin tone, a flag or a letter with a combining accent stays whole.
 *
 * Segmenting megabytes is slow in some browsers, so the text is first cut at
 * the boundaries that are certain without one: between two ASCII code units
 * that are not CR LF (Unicode TR29). Only pieces holding non-ASCII go to the
 * segmenter. `useSegmenter: false` tests the fallback, which splits by code
 * point.
 */
export function graphemes(text: string, useSegmenter = true): string[] {
  const out: string[] = [];
  const seg = useSegmenter ? graphemeSegmenter() : null;
  let start = 0;
  let mixed = false;
  const flush = (end: number) => {
    if (end <= start) return;
    const piece = text.slice(start, end);
    if (!mixed) out.push(piece);
    else if (seg) for (const part of seg.segment(piece)) out.push(part.segment);
    else for (const point of piece) out.push(point);
    start = end;
    mixed = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (i > start) {
      const previous = text.charCodeAt(i - 1);
      if (isAscii(previous) && isAscii(code) && !(previous === CR && code === LF)) flush(i);
    }
    if (!isAscii(code)) mixed = true;
  }
  flush(text.length);
  return out;
}

/** Characters reversed, keeping each grapheme cluster intact. */
export function reverseCharacters(text: string, useSegmenter = true): string {
  return graphemes(text, useSegmenter).reverse().join('');
}

/**
 * Words (runs of anything but whitespace) in the opposite order. The
 * whitespace between them stays where it was, so line breaks and indents keep
 * their places and punctuation travels with its word.
 */
export function reverseWords(text: string): string {
  const parts = text.split(/(\s+)/u);
  const words: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i];
    if (part) words.push(part);
  }
  let next = words.length - 1;
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i]) {
      parts[i] = words[next] ?? '';
      next -= 1;
    }
  }
  return parts.join('');
}

const LINE_BREAK = /(\r\n|\n|\r)/;

/** The tool's transformation: characters or words, per line or across the whole text. */
export function reverseText(input: string, options: Options, useSegmenter = true): string {
  const reverse =
    options.mode === 'words'
      ? reverseWords
      : (text: string) => reverseCharacters(text, useSegmenter);
  if (options.scope === 'whole') return reverse(input);
  return input
    .split(LINE_BREAK)
    .map((part, i) => (i % 2 === 1 ? part : reverse(part)))
    .join('');
}
