import { isBlankLine, joinLines, splitLines } from '@/engines/text-lines';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type NumberResult =
  | { mode: 'add'; output: string; count: number; first: number; last: number }
  | { mode: 'strip'; output: string; count: number }
  | { mode: 'unchanged'; output: string; firstUnnumbered: number };

const SEPARATORS: Record<Options['separator'], string> = {
  dot: code`. `,
  colon: code`: `,
  paren: code`) `,
  pipe: code` | `,
  tab: code`\t`,
  space: code` `,
};

/**
 * A number at the start of a line, optionally indented, followed by one of the separators this
 * tool writes and then a single space or tab (or the end of the line). Only one space is taken
 * so that indentation after the number survives. "3.14 is pi" does not match: the full stop must
 * be followed by a space.
 */
const NUMBERED = /^[ \t]*\d+(?:[ \t]*[.:)\]|](?:[ \t]|$)|[ \t]|$)/;

function addNumbers(text: string, options: Options): NumberResult {
  const { lines, eol, trailingNewline } = splitLines(text);
  const start = Math.trunc(options.start);
  if (!Number.isFinite(start) || start < 0 || start > 1_000_000_000) {
    throw new ToolError(s.tooLarge);
  }
  const count = options.skipBlank
    ? lines.filter((line) => !isBlankLine(line)).length
    : lines.length;
  const last = start + Math.max(count, 1) - 1;
  const width = String(last).length;
  const separator = SEPARATORS[options.separator];

  let next = start;
  const numbered = lines.map((line) => {
    if (options.skipBlank && isBlankLine(line)) return line;
    const digits = String(next);
    next += 1;
    const padded =
      options.padding === 'zeros'
        ? digits.padStart(width, '0')
        : options.padding === 'spaces'
          ? digits.padStart(width, ' ')
          : digits;
    return padded + separator + line;
  });
  return {
    mode: 'add',
    output: joinLines(numbered, eol, trailingNewline),
    count,
    first: start,
    last: count === 0 ? start : last,
  };
}

function stripNumbers(text: string): NumberResult {
  const { lines, eol, trailingNewline } = splitLines(text);
  let count = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (isBlankLine(line)) continue;
    if (!NUMBERED.test(line))
      return { mode: 'unchanged', output: text, firstUnnumbered: index + 1 };
    count += 1;
  }
  const stripped = lines.map((line) => (isBlankLine(line) ? line : line.replace(NUMBERED, '')));
  return { mode: 'strip', output: joinLines(stripped, eol, trailingNewline), count };
}

export function lineNumbers(text: string, options: Options): NumberResult {
  return options.mode === 'strip' ? stripNumbers(text) : addNumbers(text, options);
}
