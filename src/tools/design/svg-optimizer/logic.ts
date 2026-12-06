import { isSvgRoot, needsNamespace, readRootTag } from '@/engines/svg-document';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatChange } from '@/lib/format';
import type { Tone } from '@/lib/readout';
import { byteLength } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export type Optimized = {
  output: string;
  before: number;
  after: number;
  /** The root has no SVG namespace, so neither version can be drawn as an image. */
  noNamespace: boolean;
};

type SvgoParserError = Error & { reason: string; line: number; column: number };

function isParserError(error: unknown): error is SvgoParserError {
  return error instanceof Error && error.name === 'SvgoParserError';
}

/** Minifies SVG markup with svgo's default preset and the person's settings. */
export async function optimizeSvg(input: string, options: Options): Promise<Optimized> {
  const root = readRootTag(input);
  if (!isSvgRoot(root)) throw new ToolError(s.notSvg(root.name));

  const { optimize } = await import('svgo/browser');
  let output: string;
  try {
    output = optimize(input, {
      multipass: options.multipass,
      floatPrecision: Math.round(options.precision),
      js2svg: { pretty: options.pretty, indent: 2 },
      plugins: [
        {
          name: 'preset-default',
          params: { overrides: options.keepIds ? { cleanupIds: false } : {} },
        },
        ...(options.removeScripts ? (['removeScripts'] as const) : []),
      ],
    }).data;
  } catch (error) {
    if (isParserError(error)) {
      throw new ToolError(s.invalidXml, {
        detail: s.xmlProblem(error.line, error.column, error.reason),
        cause: error,
      });
    }
    if (error instanceof RangeError) throw new ToolError(s.tooComplex, { cause: error });
    throw error;
  }

  return {
    output,
    before: byteLength(input),
    after: byteLength(output),
    noNamespace: needsNamespace(root),
  };
}

export function savingsNotice(result: Pick<Optimized, 'before' | 'after'>): {
  tone: Tone;
  text: string;
} {
  const before = formatBytes(result.before);
  const after = formatBytes(result.after);
  const change = formatChange(result.before, result.after);
  if (result.after < result.before) return { tone: 'ok', text: s.smaller(before, after, change) };
  if (result.after === result.before) return { tone: 'info', text: s.unchanged(before) };
  return { tone: 'warn', text: s.larger(before, after, change) };
}

/** What crosses the worker boundary: a ToolError's detail would otherwise be lost there. */
export type OptimizeOutcome =
  { ok: true; result: Optimized } | { ok: false; message: string; detail?: string };

export async function optimizeInWorker(input: string, options: Options): Promise<OptimizeOutcome> {
  try {
    return { ok: true, result: await optimizeSvg(input, options) };
  } catch (error) {
    if (error instanceof ToolError) {
      return { ok: false, message: error.message, detail: error.detail };
    }
    throw error;
  }
}

export function resultFromOutcome(outcome: OptimizeOutcome): Optimized {
  if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
  return outcome.result;
}
