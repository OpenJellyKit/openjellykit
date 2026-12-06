import { parseJsonSource } from '@/engines/json-source';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import type { Options } from './options';
import { s } from './strings';

export type Conversion = { output: string; summary: string; warnings: string[] };

const loadToml = lazyLib(() => import('smol-toml'));

/** Deepest nesting either direction writes. */
export const MAX_DEPTH = 1000;

type Counts = { keys: number; nonFinite: number; dates: number };

/**
 * JSON text for a parsed TOML value. Written by hand because JSON.stringify cannot write the
 * BigInt that holds a 64-bit TOML integer, and would turn nan and inf into null.
 */
export function toJsonText(value: unknown, indent: string, counts: Counts, depth = 0): string {
  if (depth > MAX_DEPTH) throw new ToolError(s.tooDeep);
  const pad = indent.repeat(depth + 1);
  const close = indent.repeat(depth);
  const newline = indent === '' ? '' : '\n';
  const colon = indent === '' ? ':' : ': ';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return JSON.stringify(value);
    counts.nonFinite++;
    return JSON.stringify(Number.isNaN(value) ? 'nan' : value > 0 ? 'inf' : '-inf');
  }
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (value instanceof Date) {
    counts.dates++;
    // The TOML library keeps the form the date was written in; it adds milliseconds that were not.
    return JSON.stringify(value.toISOString().replace(/\.000(?=$|[Z+-])/, ''));
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => pad + toJsonText(item, indent, counts, depth + 1));
    return `[${newline}${items.join(`,${newline}`)}${newline}${close}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length === 0) return '{}';
    counts.keys += entries.length;
    const items = entries.map(
      ([key, item]) =>
        `${pad}${JSON.stringify(key)}${colon}${toJsonText(item, indent, counts, depth + 1)}`,
    );
    return `{${newline}${items.join(`,${newline}`)}${newline}${close}}`;
  }
  return 'null';
}

function isTomlError(error: unknown): error is Error & { line: number; column: number } {
  return (
    error instanceof Error &&
    typeof (error as { line?: unknown }).line === 'number' &&
    typeof (error as { column?: unknown }).column === 'number'
  );
}

/** The reason in a TOML error, without the library's lead-in and code excerpt. */
function tomlReason(message: string): string {
  const first = message.split('\n')[0] ?? message;
  return first.replace(/^Invalid TOML document:\s*/, '').replace(/\.$/, '');
}

const INDENT: Record<Options['indent'], string> = { '2': '  ', '4': '    ', min: '' };

async function tomlToJson(input: string, options: Options): Promise<Conversion> {
  const { parse } = await loadToml();
  let value: unknown;
  try {
    value = parse(input, { integersAsBigInt: 'asNeeded' });
  } catch (error) {
    if (!isTomlError(error)) throw error;
    throw new ToolError(s.invalidToml, {
      detail: s.tomlProblem(error.line, error.column, tomlReason(error.message)),
    });
  }
  const counts: Counts = { keys: 0, nonFinite: 0, dates: 0 };
  const output = toJsonText(value, INDENT[options.indent], counts);
  const warnings: string[] = [];
  if (counts.nonFinite > 0) warnings.push(s.nonFinite(counts.nonFinite));
  if (counts.dates > 0) warnings.push(s.datesAsText(counts.dates));
  if (/^[ \t]*#/m.test(input)) warnings.push(s.commentsLost);
  return { output, summary: s.toJsonSummary(counts.keys), warnings };
}

/** A copy without nulls, which TOML cannot hold, counting what was removed and the keys kept. */
export function withoutNulls(value: unknown, counts: { nulls: number; keys: number }): unknown {
  if (Array.isArray(value)) {
    const kept: unknown[] = [];
    for (const item of value) {
      if (item === null) counts.nulls++;
      else kept.push(withoutNulls(item, counts));
    }
    return kept;
  }
  if (value !== null && typeof value === 'object') {
    const out = Object.create(null) as Record<string, unknown>;
    for (const [key, item] of Object.entries(value)) {
      if (item === null) {
        counts.nulls++;
        continue;
      }
      counts.keys++;
      out[key] = withoutNulls(item, counts);
    }
    return out;
  }
  return value;
}

async function jsonToToml(input: string): Promise<Conversion> {
  const parsed = parseJsonSource(input);
  if (!parsed.ok) {
    throw new ToolError(s.invalidJson, {
      detail: s.jsonPosition(parsed.error.at.line, parsed.error.at.column),
    });
  }
  if (parsed.value === null || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
    throw new ToolError(s.notATable, { detail: s.notATableDetail });
  }
  if (parsed.stats.maxDepth > MAX_DEPTH) throw new ToolError(s.tooDeep);
  const counts = { nulls: 0, keys: 0 };
  const value = withoutNulls(parsed.value, counts);
  const { stringify } = await loadToml();
  let output: string;
  try {
    output = stringify(value, { maxDepth: MAX_DEPTH + 1 });
  } catch (error) {
    if (error instanceof Error && /depth/i.test(error.message)) throw new ToolError(s.tooDeep);
    throw new ToolError(s.cannotWrite, { cause: error });
  }
  const warnings: string[] = [];
  if (counts.nulls > 0) warnings.push(s.nullsDropped(counts.nulls));
  const unsafe = parsed.warningCounts.unsafeInteger + parsed.warningCounts.numberOverflow;
  if (unsafe > 0) warnings.push(s.unsafeNumbers(unsafe));
  return {
    output: output.replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '\n'),
    summary: s.toTomlSummary(counts.keys),
    warnings,
  };
}

export function convert(input: string, options: Options): Promise<Conversion> {
  return options.direction === 'toml-to-json' ? tomlToJson(input, options) : jsonToToml(input);
}
