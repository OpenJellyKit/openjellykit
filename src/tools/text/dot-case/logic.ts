import { toDelimitedLines } from '@/engines/text-case';
import type { Options } from './options';

const SEPARATORS: Record<Options['separator'], string> = {
  dot: '.',
  slash: '/',
  backslash: '\\',
};

/** Converts each line of `input` into one delimited name. */
export function convertDelimited(input: string, options: Options): string {
  return toDelimitedLines(input, SEPARATORS[options.separator], options.letters);
}
