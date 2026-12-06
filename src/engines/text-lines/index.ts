/**
 * Splitting text into lines and putting it back together without losing how the lines were
 * ended. Used by every tool that works line by line, so a Windows file stays a Windows file.
 */

export type LineEnding = '\n' | '\r\n' | '\r';

export type SplitText = {
  lines: string[];
  /** The ending of the first line break found; `\n` when there is none. */
  eol: LineEnding;
  /** The text ended with a line break, which is not counted as an extra empty line. */
  trailingNewline: boolean;
};

const BREAK = /\r\n|\r|\n/;

/** Splits on `\r\n`, `\r` or `\n`. Empty text has no lines. */
export function splitLines(text: string): SplitText {
  if (text === '') return { lines: [], eol: '\n', trailingNewline: false };
  const found = BREAK.exec(text);
  const eol = (found?.[0] ?? '\n') as LineEnding;
  const lines = text.split(/\r\n|\r|\n/);
  const trailingNewline = lines.length > 1 && lines[lines.length - 1] === '';
  if (trailingNewline) lines.pop();
  return { lines, eol, trailingNewline };
}

/** The inverse of `splitLines`. No lines gives empty text, even with a trailing newline. */
export function joinLines(
  lines: readonly string[],
  eol: LineEnding = '\n',
  trailingNewline = false,
): string {
  if (lines.length === 0) return '';
  return lines.join(eol) + (trailingNewline ? eol : '');
}

/**
 * Horizontal white space: everything `\s` matches except line breaks, plus the byte-order mark,
 * which `\s` already covers. Kept as a source string so callers can build their own patterns.
 */
export const HORIZONTAL_SPACE =
  '[\\t\\v\\f \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]';

const LEADING = new RegExp(`^${HORIZONTAL_SPACE}+`);
const TRAILING = new RegExp(`${HORIZONTAL_SPACE}+$`);
const ONLY_SPACE = new RegExp(`^${HORIZONTAL_SPACE}*$`);

export function trimLine(line: string): string {
  return line.replace(LEADING, '').replace(TRAILING, '');
}

export function isBlankLine(line: string): boolean {
  return ONLY_SPACE.test(line);
}
