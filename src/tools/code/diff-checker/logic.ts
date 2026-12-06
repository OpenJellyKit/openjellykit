import { diffLines, type DiffRow } from '@/engines/line-diff';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type SkipRow = { kind: 'skip'; count: number };
export type ViewRow = DiffRow | SkipRow;

export type Comparison = {
  rows: ViewRow[];
  added: number;
  removed: number;
  changed: number;
  identical: boolean;
  /** Rows before the display cap was applied. */
  total: number;
};

/** Unchanged lines kept around each change when the rest are folded away. */
export const CONTEXT = 3;
/** Rows drawn at most. A comparison with more says so. */
export const MAX_ROWS = 2000;
export const MAX_JSON_DEPTH = 512;

type Side = 'original' | 'changed';

function tooDeep(side: Side): ToolError {
  return new ToolError(side === 'original' ? s.originalTooDeep : s.changedTooDeep);
}

/** JSON text with sorted keys and two-space indentation, built without an intermediate object. */
function canonical(value: unknown, depth: number, side: Side, indent: string): string {
  if (depth > MAX_JSON_DEPTH) throw tooDeep(side);
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => inner + canonical(item, depth + 1, side, inner));
    return `[\n${items.join(',\n')}\n${indent}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length === 0) return '{}';
  const entries = keys.map(
    (key) => `${inner}${JSON.stringify(key)}: ${canonical(record[key], depth + 1, side, inner)}`,
  );
  return `{\n${entries.join(',\n')}\n${indent}}`;
}

/** Formats a JSON text the same way every time: sorted keys, two-space indent. */
export function canonicalJson(text: string, side: Side): string {
  if (text.trim() === '') return '';
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    if (error instanceof RangeError) throw tooDeep(side);
    throw new ToolError(side === 'original' ? s.originalNotJson : s.changedNotJson, {
      detail: s.jsonHint,
    });
  }
  return canonical(value, 0, side, '');
}

/** Hides runs of unchanged rows, keeping `context` rows next to every change. */
export function foldRows(rows: DiffRow[], context = CONTEXT): ViewRow[] {
  const keep = new Array<boolean>(rows.length).fill(false);
  rows.forEach((row, index) => {
    if (row.kind === 'same') return;
    const from = Math.max(0, index - context);
    const to = Math.min(rows.length - 1, index + context);
    for (let k = from; k <= to; k++) keep[k] = true;
  });
  const out: ViewRow[] = [];
  let hidden = 0;
  rows.forEach((row, index) => {
    if (keep[index]) {
      if (hidden > 0) out.push({ kind: 'skip', count: hidden });
      hidden = 0;
      out.push(row);
    } else {
      hidden++;
    }
  });
  if (hidden > 0 && out.length > 0) out.push({ kind: 'skip', count: hidden });
  return out;
}

export async function compareTexts(
  original: string,
  changed: string,
  options: Options,
): Promise<Comparison> {
  const left = options.asJson ? canonicalJson(original, 'original') : original;
  const right = options.asJson ? canonicalJson(changed, 'changed') : changed;
  const diff = await diffLines(left, right, {
    ignoreCase: options.ignoreCase,
    ignoreWhitespace: options.ignoreWhitespace,
  });
  const identical = diff.added + diff.removed + diff.changed === 0;
  const all: ViewRow[] = options.showUnchanged ? diff.rows : foldRows(diff.rows);
  return {
    rows: all.slice(0, MAX_ROWS),
    added: diff.added,
    removed: diff.removed,
    changed: diff.changed,
    identical,
    total: all.length,
  };
}
