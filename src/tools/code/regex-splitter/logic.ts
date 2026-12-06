import { compilePattern, flagsFor, splitByPattern } from '@/engines/regex-run';
import type { Options } from './options';

/** Compiles the pattern; throws a ToolError for an empty or invalid one. */
export function checkPattern(options: Options): RegExp {
  return compilePattern(options.pattern, flagsFor(options));
}

export type Split = {
  output: string;
  pieces: number;
  dropped: number;
  /** False when the pattern never matched, so the text came back whole. */
  matched: boolean;
};

export function splitText(text: string, options: Options): Split {
  const { pieces, delimiters } = splitByPattern(checkPattern(options), text);
  let items: string[] = [];
  pieces.forEach((piece, index) => {
    items.push(piece);
    const delimiter = delimiters[index];
    if (options.keepDelimiters && delimiter !== undefined) items.push(delimiter);
  });
  if (options.trim) items = items.map((item) => item.trim());
  const before = items.length;
  if (options.dropEmpty) items = items.filter((item) => item !== '');
  const output = options.format === 'json' ? JSON.stringify(items, null, 2) : items.join('\n');
  return {
    output,
    pieces: items.length,
    dropped: before - items.length,
    matched: delimiters.length > 0,
  };
}
