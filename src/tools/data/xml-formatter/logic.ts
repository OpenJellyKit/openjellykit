import { formatXml } from '@/engines/xml-markup';
import { charCount } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

const INDENTS = { '2': '  ', '4': '    ', tab: '\t' } as const;

export function transform(input: string, options: Options): { output: string; summary: string } {
  const { output, stats } = formatXml(input, {
    mode: options.mode,
    indent: INDENTS[options.indent],
    keepComments: options.keepComments,
  });
  const summary =
    options.mode === 'minify'
      ? s.minified(charCount(input), charCount(output))
      : s.formatted(stats.elements, stats.maxDepth);
  return { output, summary };
}
