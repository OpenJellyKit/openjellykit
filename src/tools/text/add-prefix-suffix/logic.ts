import { readEscapes } from '@/engines/csv-grid';
import { isBlankLine, joinLines, splitLines, trimLine } from '@/engines/text-lines';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type AffixResult = { output: string; changed: number };

export function addPrefixSuffix(text: string, options: Options): AffixResult {
  const { lines, eol, trailingNewline } = splitLines(text);
  // A \n typed as an escape takes the text's own line ending, so a Windows file stays one.
  const read = (value: string) =>
    options.escapes ? readEscapes(value).replace(/\n/g, eol) : value;
  const prefix = read(options.prefix);
  const suffix = read(options.suffix);
  if (prefix === '' && suffix === '' && !options.trim) throw new ToolError(s.nothingToAdd);
  let changed = 0;
  const out = lines.map((line) => {
    if (options.skipBlank && isBlankLine(line)) return options.trim ? '' : line;
    const body = options.trim ? trimLine(line) : line;
    const next = prefix + body + suffix;
    if (next !== line) changed += 1;
    return next;
  });
  return { output: joinLines(out, eol, trailingNewline), changed };
}
