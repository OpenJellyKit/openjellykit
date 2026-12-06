import { readEscapes } from '@/engines/csv-grid';
import { splitLines, trimLine } from '@/engines/text-lines';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type JoinSplitResult = { mode: 'join' | 'split'; output: string; count: number };

function tidy(items: readonly string[], options: Options): string[] {
  const trimmed = options.trim ? items.map(trimLine) : [...items];
  return options.skipEmpty ? trimmed.filter((item) => trimLine(item) !== '') : trimmed;
}

export function joinSplitLines(text: string, options: Options): JoinSplitResult {
  const read = (value: string) => (options.escapes ? readEscapes(value) : value);
  if (options.mode === 'split') {
    const delimiter = read(options.delimiter);
    if (delimiter === '') throw new ToolError(s.noDelimiter);
    if (text === '') return { mode: 'split', output: '', count: 0 };
    // Lines the text already has stay separate items, so trimming and skipping see each one; the
    // break that ends a file is not an item of its own.
    const pieces = text
      .replace(/(?:\r\n|\r|\n)$/, '')
      .split(delimiter)
      .flatMap((piece) => piece.split(/\r\n|\r|\n/));
    const items = tidy(pieces, options);
    return { mode: 'split', output: items.join('\n'), count: items.length };
  }
  const items = tidy(splitLines(text).lines, options);
  return { mode: 'join', output: items.join(read(options.separator)), count: items.length };
}
