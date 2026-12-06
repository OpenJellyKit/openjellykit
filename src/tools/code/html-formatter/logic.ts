import { formatWithPrettier } from '@/engines/prettier-format';
import { formatBytes, formatNumber } from '@/lib/format';
import { byteLength } from '@/lib/text';
import { minifyHtml } from './minify';
import type { Options } from './options';
import { s } from './strings';

export type HtmlResult = { output: string; summary?: string; warnings: string[] };

/** "1.2 KB down to 800 B: 34.9% smaller." */
export function savingsSummary(before: number, after: number): string {
  if (after >= before) return s.notSmaller(formatBytes(after));
  const percent = ((before - after) / before) * 100;
  return s.saved(formatBytes(before), formatBytes(after), formatNumber(percent, 1));
}

/** Formats or minifies HTML, as the options say. */
export async function processHtml(
  source: string,
  options: Options,
  signal?: AbortSignal,
): Promise<HtmlResult> {
  if (source.trim() === '') return { output: '', warnings: [] };
  if (options.mode === 'minify') {
    const { output, warnings } = await minifyHtml(source, options);
    return {
      output,
      warnings,
      summary: savingsSummary(byteLength(source), byteLength(output)),
    };
  }
  const indent = options.indent === 'tab' ? 'tab' : options.indent === '4' ? 4 : 2;
  const output = await formatWithPrettier(
    source,
    'html',
    {
      indent,
      printWidth: Number(options.width),
      singleAttributePerLine: options.attributes === 'each',
    },
    signal,
  );
  return { output, warnings: [] };
}
