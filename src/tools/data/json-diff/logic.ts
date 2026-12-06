import {
  canonicalKey,
  canonicalNumber,
  formatPath,
  isJsonArray,
  isJsonObject,
  JsonNumber,
  parseJson,
  stringifyJson,
  type JsonValue,
  type ParsedJson,
  type PathSegment,
} from '@/engines/json-tree';
import { isToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type ChangeKind = 'added' | 'removed' | 'changed';

export type Change = {
  kind: ChangeKind;
  path: PathSegment[];
  before?: JsonValue;
  after?: JsonValue;
};

export type DiffResult = { changes: Change[]; fellBack: boolean };

/** Largest table one array alignment may fill, and the total for one comparison. */
const MAX_CELLS_PER_ARRAY = 4_000_000;
const MAX_CELLS_TOTAL = 20_000_000;

function sameScalar(a: JsonValue, b: JsonValue): boolean {
  if (a instanceof JsonNumber && b instanceof JsonNumber) {
    return a.raw === b.raw || canonicalNumber(a.raw) === canonicalNumber(b.raw);
  }
  return a === b;
}

/**
 * Lists what changed from `a` to `b`. Objects are compared key by key, in any
 * order; numbers by value (1.0 equals 1); arrays by position, or by matching
 * equal items first (a longest common subsequence) when `arrays` is 'match'.
 */
export function diffJson(a: JsonValue, b: JsonValue, arrays: Options['arrays']): DiffResult {
  const changes: Change[] = [];
  let fellBack = false;
  let cellsLeft = MAX_CELLS_TOTAL;
  const path: PathSegment[] = [];

  const at = (segment: PathSegment) => [...path, segment];

  const compare = (x: JsonValue, y: JsonValue) => {
    if (isJsonObject(x) && isJsonObject(y)) {
      for (const [key, value] of x) {
        if (y.has(key)) {
          path.push(key);
          compare(value, y.get(key) ?? null);
          path.pop();
        } else changes.push({ kind: 'removed', path: at(key), before: value });
      }
      for (const [key, value] of y) {
        if (!x.has(key)) changes.push({ kind: 'added', path: at(key), after: value });
      }
      return;
    }
    if (isJsonArray(x) && isJsonArray(y)) {
      if (arrays === 'match') compareMatched(x, y);
      else compareByIndex(x, y, 0, 0, Math.max(x.length, y.length));
      return;
    }
    if (!sameScalar(x, y)) changes.push({ kind: 'changed', path: [...path], before: x, after: y });
  };

  const compareByIndex = (x: JsonValue[], y: JsonValue[], xi: number, yi: number, n: number) => {
    for (let k = 0; k < n; k++) {
      const i = xi + k;
      const j = yi + k;
      if (i < x.length && j < y.length) {
        path.push(j);
        compare(x[i] ?? null, y[j] ?? null);
        path.pop();
      } else if (i < x.length) changes.push({ kind: 'removed', path: at(i), before: x[i] ?? null });
      else if (j < y.length) changes.push({ kind: 'added', path: at(j), after: y[j] ?? null });
    }
  };

  /** Compares unmatched runs: pairs them up by position, the rest added or removed. */
  const flushGap = (x: JsonValue[], y: JsonValue[], removed: number[], added: number[]) => {
    const paired = Math.min(removed.length, added.length);
    for (let k = 0; k < paired; k++) {
      const j = added[k] as number;
      path.push(j);
      compare(x[removed[k] as number] ?? null, y[j] ?? null);
      path.pop();
    }
    for (const i of removed.slice(paired)) {
      changes.push({ kind: 'removed', path: at(i), before: x[i] ?? null });
    }
    for (const j of added.slice(paired)) {
      changes.push({ kind: 'added', path: at(j), after: y[j] ?? null });
    }
    removed.length = 0;
    added.length = 0;
  };

  const compareMatched = (x: JsonValue[], y: JsonValue[]) => {
    const xKeys = x.map(canonicalKey);
    const yKeys = y.map(canonicalKey);
    let start = 0;
    while (start < x.length && start < y.length && xKeys[start] === yKeys[start]) start++;
    let xEnd = x.length;
    let yEnd = y.length;
    while (xEnd > start && yEnd > start && xKeys[xEnd - 1] === yKeys[yEnd - 1]) {
      xEnd--;
      yEnd--;
    }
    const n = xEnd - start;
    const m = yEnd - start;
    if (n === 0 && m === 0) return;
    const cells = (n + 1) * (m + 1);
    if (cells > MAX_CELLS_PER_ARRAY || cells > cellsLeft) {
      fellBack = true;
      compareByIndex(x, y, start, start, Math.max(n, m));
      return;
    }
    cellsLeft -= cells;
    // lcs[i * (m + 1) + j]: length of the longest common run of x[start+i..] and y[start+j..].
    const lcs = new Uint32Array(cells);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i * (m + 1) + j] =
          xKeys[start + i] === yKeys[start + j]
            ? (lcs[(i + 1) * (m + 1) + j + 1] ?? 0) + 1
            : Math.max(lcs[(i + 1) * (m + 1) + j] ?? 0, lcs[i * (m + 1) + j + 1] ?? 0);
      }
    }
    const removed: number[] = [];
    const added: number[] = [];
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && xKeys[start + i] === yKeys[start + j]) {
        flushGap(x, y, removed, added);
        i++;
        j++;
      } else if (
        j >= m ||
        (i < n && (lcs[(i + 1) * (m + 1) + j] ?? 0) >= (lcs[i * (m + 1) + j + 1] ?? 0))
      ) {
        removed.push(start + i++);
      } else {
        added.push(start + j++);
      }
    }
    flushGap(x, y, removed, added);
  };

  compare(a, b);
  return { changes, fellBack };
}

/** Rows shown in the table; the rest are counted. */
export const MAX_ROWS = 500;
const PREVIEW_CHARS = 120;

export function preview(value: JsonValue | undefined): string {
  if (value === undefined) return '';
  const text = stringifyJson(value);
  const chars = Array.from(text);
  return chars.length > PREVIEW_CHARS ? `${chars.slice(0, PREVIEW_CHARS - 1).join('')}…` : text;
}

const LABELS: Record<ChangeKind, string> = {
  added: s.added,
  removed: s.removed,
  changed: s.changedLabel,
};

export function buildReadout(diff: DiffResult, original: ParsedJson, changed: ParsedJson): Readout {
  const notes: ReadoutSection[] = [];
  for (const [parsed, which] of [
    [original, s.theOriginal],
    [changed, s.theChanged],
  ] as const) {
    const first = parsed.firstDuplicate;
    if (first) {
      notes.push({
        kind: 'note',
        tone: 'warn',
        text: s.duplicateKeys(which, first.key, first.line, first.column),
      });
    }
  }
  if (diff.fellBack) notes.push({ kind: 'note', tone: 'info', text: s.fellBack });
  const total = diff.changes.length;
  if (total === 0) {
    return { summary: { tone: 'ok', text: s.equivalent }, sections: notes };
  }
  const count = (kind: ChangeKind) => diff.changes.filter((change) => change.kind === kind).length;
  const shown = diff.changes.slice(0, MAX_ROWS);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.added, value: formatNumber(count('added')) },
        { label: s.removed, value: formatNumber(count('removed')) },
        { label: s.changedLabel, value: formatNumber(count('changed')) },
      ],
    },
    {
      kind: 'table',
      columns: [s.change, s.path, s.before, s.after],
      rows: shown.map((change) => [
        LABELS[change.kind],
        formatPath(change.path),
        preview(change.before),
        preview(change.after),
      ]),
    },
  ];
  if (total > shown.length) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.showingFirst(shown.length, total),
    });
  }
  return {
    summary: { tone: 'info', text: s.differencesFound(total) },
    sections: [...sections, ...notes],
  };
}

export type CompareOutcome =
  { ok: true; readout: Readout } | { ok: false; message: string; detail?: string };

function parseSide(text: string, message: string): ParsedJson | CompareOutcome {
  try {
    return parseJson(text);
  } catch (error) {
    if (!isToolError(error)) throw error;
    return { ok: false, message, detail: error.detail ?? error.message };
  }
}

/**
 * Parses and compares two documents. A parse error comes back as data rather
 * than being thrown, because this runs in a worker, and an error thrown there
 * loses its detail (the line and column) on the way back.
 */
export function compareDocuments(
  originalText: string,
  changedText: string,
  options: Options,
): CompareOutcome {
  const original = parseSide(originalText, s.originalInvalid);
  if ('ok' in original) return original;
  const changed = parseSide(changedText, s.changedInvalid);
  if ('ok' in changed) return changed;
  const diff = diffJson(original.value, changed.value, options.arrays);
  return { ok: true, readout: buildReadout(diff, original, changed) };
}
