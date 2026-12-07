import { isBlankLine, joinLines, splitLines } from '@/engines/text-lines';
import { ToolError } from '@/lib/errors';
import { charCount } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export type WrapResult =
  | { mode: 'wrap'; output: string; changed: number; longest: number; overflow: number }
  | { mode: 'unwrap'; output: string; joined: number };

/** A tab is counted as four columns, the width most editors give it by default. */
const TAB_WIDTH = 4;

export function columns(text: string): number {
  let tabs = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 9) tabs += 1;
  }
  return charCount(text) + tabs * (TAB_WIDTH - 1);
}

let segmenter: Intl.Segmenter | null | undefined;

/** Splits into user-perceived characters, so a long word is never cut inside an emoji or accent. */
function graphemes(text: string): string[] {
  if (/^[\x00-\x7f]*$/.test(text)) return text.split('');
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== 'undefined' && 'Segmenter' in Intl
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  if (!segmenter) return [...text];
  return Array.from(segmenter.segment(text), (part) => part.segment);
}

type Wrapped = { lines: string[]; split: boolean };

function wrapLine(line: string, width: number, options: Options): Wrapped {
  if (columns(line) <= width) return { lines: [line], split: false };
  const indent = /^[ \t]*/.exec(line)?.[0] ?? '';
  const body = line.slice(indent.length);
  let continuation = options.keepIndent ? indent : '';
  if (columns(continuation) >= width) continuation = '';
  const continuationWidth = columns(continuation);

  // Words and the runs of space between them alternate: word, gap, word, gap…
  const tokens = body.split(/([ \t]+)/);
  const out: string[] = [];
  let current = indent;
  let used = columns(indent);
  let hasWord = false;

  const newLine = () => {
    out.push(current);
    current = continuation;
    used = continuationWidth;
    hasWord = false;
  };

  for (let index = 0; index < tokens.length; index += 2) {
    const word = tokens[index] ?? '';
    if (word === '') continue;
    const gap = index > 0 ? (tokens[index - 1] ?? '') : '';
    const wordWidth = columns(word);
    const gapWidth = hasWord ? columns(gap) : 0;
    if (used + gapWidth + wordWidth <= width) {
      current += (hasWord ? gap : '') + word;
      used += gapWidth + wordWidth;
      hasWord = true;
      continue;
    }
    if (hasWord) newLine();
    if (used + wordWidth <= width || !options.breakLongWords) {
      current += word;
      used += wordWidth;
      hasWord = true;
      continue;
    }
    // Each piece is one visible character, and a word holds no tabs, so each is one column;
    // measuring them one by one made a long word take seconds.
    for (const piece of graphemes(word)) {
      if (hasWord && used + 1 > width) newLine();
      current += piece;
      used += 1;
      hasWord = true;
    }
  }
  if (hasWord || out.length === 0) out.push(current);
  return { lines: out, split: out.length > 1 };
}

function wrap(text: string, options: Options): WrapResult {
  const width = Math.trunc(options.width);
  if (!Number.isFinite(width) || width < 1 || width > 1000) throw new ToolError(s.badWidth);
  const { lines, eol, trailingNewline } = splitLines(text);
  const out: string[] = [];
  let changed = 0;
  for (const line of lines) {
    const wrapped = wrapLine(line, width, options);
    if (wrapped.split) changed += 1;
    for (const wrappedLine of wrapped.lines) out.push(wrappedLine);
  }
  let longest = 0;
  let overflow = 0;
  for (const line of out) {
    const lineWidth = columns(line);
    if (lineWidth > longest) longest = lineWidth;
    if (lineWidth > width && !isBlankLine(line)) overflow += 1;
  }
  return {
    mode: 'wrap',
    output: joinLines(out, eol, trailingNewline),
    changed,
    longest,
    overflow,
  };
}

/** A line that starts a list item keeps its own line when text is unwrapped. */
const LIST_ITEM = /^[ \t]*(?:[-*+•]|\d{1,9}[.)])[ \t]/;
/** Chinese and Japanese are written without spaces, so their lines join without one. */
const CJK_END = /[　-ヿ㐀-䶿一-鿿＀-￯]$/;
const CJK_START = /^[　-ヿ㐀-䶿一-鿿＀-￯]/;

function unwrap(text: string): WrapResult {
  const { lines, eol, trailingNewline } = splitLines(text);
  const out: string[] = [];
  let joined = 0;
  let previousBlank = true;
  for (const line of lines) {
    const blank = isBlankLine(line);
    if (blank || previousBlank || LIST_ITEM.test(line)) {
      out.push(line);
      previousBlank = blank;
      continue;
    }
    const before = (out.pop() ?? '').trimEnd();
    const after = line.trimStart();
    const glue = CJK_END.test(before) && CJK_START.test(after) ? '' : ' ';
    out.push(before + glue + after);
    joined += 1;
  }
  return { mode: 'unwrap', output: joinLines(out, eol, trailingNewline), joined };
}

export function wordWrap(text: string, options: Options): WrapResult {
  return options.mode === 'unwrap' ? unwrap(text) : wrap(text, options);
}
