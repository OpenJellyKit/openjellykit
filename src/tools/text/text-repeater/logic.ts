import { readEscapes } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { byteLength, charCount } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export const MAX_COPIES = 100_000;
/** The result has to fit in a text area that stays responsive. */
export const MAX_OUTPUT_MB = 10;
const MAX_OUTPUT_BYTES = MAX_OUTPUT_MB * 1024 * 1024;

const SEPARATORS: Record<Exclude<Options['separator'], 'custom'>, string> = {
  newline: code`\n`,
  space: code` `,
  none: '',
  comma: code`, `,
};

export type RepeatResult = { output: string; count: number; characters: number };

export function separatorFor(options: Options): string {
  return options.separator === 'custom'
    ? readEscapes(options.custom)
    : SEPARATORS[options.separator];
}

export function repeatText(text: string, options: Options): RepeatResult {
  const count = options.count;
  if (!Number.isInteger(count) || count < 1 || count > MAX_COPIES) {
    throw new ToolError(s.badCount);
  }
  const separator = separatorFor(options);
  const bytes = byteLength(text) * count + byteLength(separator) * (count - 1);
  if (bytes > MAX_OUTPUT_BYTES) throw new ToolError(s.tooLong(MAX_OUTPUT_MB));
  const output = new Array<string>(count).fill(text).join(separator);
  return { output, count, characters: charCount(output) };
}
