import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import { byteLength } from '@/lib/text';
import { minifySql } from './minify';
import type { Options } from './options';
import { s } from './strings';

export type SqlResult = { output: string; summary?: string };

const loadFormatter = lazyLib(() => import('sql-formatter'));

/** "1.2 KB down to 800 B: 34.9% smaller." */
export function savingsSummary(before: number, after: number): string {
  if (after >= before) return s.notSmaller(formatBytes(after));
  const percent = ((before - after) / before) * 100;
  return s.saved(formatBytes(before), formatBytes(after), formatNumber(percent, 1));
}

/** Turns sql-formatter's parser message into one a person can act on. */
export function describeParseError(message: string, dialect: Options['dialect']): ToolError {
  const position = /at line (\d+) column (\d+)/.exec(message);
  const unexpected = /Unexpected "(.*?)" at line/s.exec(message);
  const reason = /«EOF»/.test(message)
    ? s.endsEarly
    : s.unexpected((unexpected?.[1] ?? '').split('\n')[0]?.slice(0, 40) ?? '');
  const where = position
    ? s.atLineColumn(Number(position[1]), Number(position[2]), reason)
    : reason;
  return new ToolError(s.cannotFormat, {
    detail: dialect === 'sql' ? `${where} ${s.tryDialect}` : where,
  });
}

export async function formatSql(source: string, options: Options): Promise<string> {
  const { format } = await loadFormatter();
  try {
    return format(source, {
      language: options.dialect,
      keywordCase: options.keywordCase,
      dataTypeCase: options.keywordCase,
      functionCase: options.keywordCase,
      tabWidth: options.indent === '4' ? 4 : 2,
      useTabs: options.indent === 'tab',
    });
  } catch (error) {
    if (error instanceof Error && /^Parse error/.test(error.message)) {
      throw describeParseError(error.message, options.dialect);
    }
    throw error;
  }
}

/** Formats or minifies SQL, as the options say. */
export async function processSql(source: string, options: Options): Promise<SqlResult> {
  if (source.trim() === '') return { output: '' };
  if (options.mode === 'minify') {
    const output = minifySql(source, options.dialect, options.keepHints);
    return { output, summary: savingsSummary(byteLength(source), byteLength(output)) };
  }
  return { output: await formatSql(source, options) };
}
