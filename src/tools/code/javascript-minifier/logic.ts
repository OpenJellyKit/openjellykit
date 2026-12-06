import type { MinifyOptions } from 'terser';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import { byteLength } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

export type MinifyResult = { output: string; summary?: string; note?: string };

/** The names the code and its map are given inside the source map. */
export const SOURCE_NAME = code`script.js`;
export const OUTPUT_NAME = code`script.min.js`;
export const MAP_NAME = code`script.min.js.map`;

const loadTerser = lazyLib(() => import('terser'));

/** "1.2 KB down to 800 B: 34.9% smaller." */
export function savingsSummary(before: number, after: number): string {
  if (after >= before) return s.notSmaller(formatBytes(after));
  const percent = before === 0 ? 0 : ((before - after) / before) * 100;
  return s.saved(formatBytes(before), formatBytes(after), formatNumber(percent, 1));
}

/** The tool's options in Terser's terms. */
export function terserOptions(options: Options): MinifyOptions {
  const comments =
    options.comments === 'all' ? 'all' : options.comments === 'licence' ? 'some' : false;
  const settings: MinifyOptions = {
    compress: options.compress ? { drop_console: options.dropConsole } : false,
    mangle: options.mangle,
    module: options.module,
    toplevel: options.topLevel,
    format: { comments },
  };
  if (options.sourceMap !== 'none') {
    settings.sourceMap = {
      filename: OUTPUT_NAME,
      includeSources: true,
      url: options.sourceMap === 'inline' ? 'inline' : MAP_NAME,
    };
  }
  return settings;
}

type TerserParseError = { message?: string; line?: number; col?: number };

/** Minifies JavaScript with Terser, reporting the size saved. */
export async function minifyJavaScript(
  source: string,
  options: Options,
  signal?: AbortSignal,
): Promise<MinifyResult> {
  if (source.trim() === '') return { output: '' };
  const terser = await loadTerser();
  signal?.throwIfAborted();
  let result: Awaited<ReturnType<typeof terser.minify>>;
  try {
    result = await terser.minify({ [SOURCE_NAME]: source }, terserOptions(options));
  } catch (error) {
    const parse = error as TerserParseError;
    const reason = parse.message ?? '';
    if (typeof parse.line === 'number' && typeof parse.col === 'number') {
      // Terser counts columns from 0; editors count from 1.
      throw new ToolError(s.invalid, {
        detail: s.atLineColumn(parse.line, parse.col + 1, reason),
        cause: error,
      });
    }
    throw new ToolError(s.invalid, { detail: reason || undefined, cause: error });
  }
  const minified = result.code ?? '';
  const summary = savingsSummary(byteLength(source), byteLength(minified));
  if (options.sourceMap === 'file') {
    const map = typeof result.map === 'string' ? result.map : JSON.stringify(result.map ?? {});
    return { output: map, summary, note: s.mapNote(MAP_NAME) };
  }
  return { output: minified, summary };
}
