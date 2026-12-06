import { formatWithPrettier } from '@/engines/prettier-format';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import { byteLength } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export type CssResult = { output: string; summary?: string };

const loadCsso = lazyLib(() => import('csso'));

/** "1.2 KB down to 800 B: 34.9% smaller." Kept separate so it can be tested on its own. */
export function savingsSummary(before: number, after: number): string {
  if (after >= before) return s.notSmaller(formatBytes(after));
  const percent = before === 0 ? 0 : ((before - after) / before) * 100;
  return s.saved(formatBytes(before), formatBytes(after), formatNumber(percent, 1));
}

/**
 * Minifies CSS with csso. The source is parsed first, and anything the parser
 * had to skip is reported instead of being dropped without a word.
 */
export async function minifyCss(
  source: string,
  options: Pick<Options, 'mergeRules' | 'keepImportant'>,
): Promise<CssResult> {
  if (source.trim() === '') return { output: '' };
  const csso = await loadCsso();
  let first: { line: number; column: number; reason: string } | null = null;
  csso.syntax.parse(source, {
    positions: true,
    onParseError: (error: {
      line?: number;
      column?: number;
      rawMessage?: string;
      message: string;
    }) => {
      first ??= {
        line: error.line ?? 1,
        column: error.column ?? 1,
        reason: error.rawMessage ?? error.message,
      };
    },
  });
  if (first) {
    const { line, column, reason } = first;
    throw new ToolError(s.invalid, { detail: s.atLineColumn(line, column, reason) });
  }
  const { css } = csso.minify(source, {
    restructure: options.mergeRules,
    comments: options.keepImportant ? 'exclamation' : false,
  });
  return { output: css, summary: savingsSummary(byteLength(source), byteLength(css)) };
}

/** Formats or minifies CSS, as the options say. */
export async function processCss(
  source: string,
  options: Options,
  signal?: AbortSignal,
): Promise<CssResult> {
  if (options.mode === 'minify') return minifyCss(source, options);
  const indent = options.indent === 'tab' ? 'tab' : options.indent === '4' ? 4 : 2;
  return { output: await formatWithPrettier(source, 'css', { indent }, signal) };
}
