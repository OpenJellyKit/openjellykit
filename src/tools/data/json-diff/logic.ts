import {
  canonicalNumber,
  compareCodeUnits,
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

/** Edit-distance cap per array and total Myers work budget for one comparison. */
const MAX_EDIT_DISTANCE = 2048;
const MAX_MYERS_STEPS_TOTAL = 20_000_000;

function sameScalar(a: JsonValue, b: JsonValue): boolean {
  if (a instanceof JsonNumber && b instanceof JsonNumber) {
    return a.raw === b.raw || canonicalNumber(a.raw) === canonicalNumber(b.raw);
  }
  return a === b;
}

/**
 * Creates a per-comparison memoized canonical key builder backed by a WeakMap,
 * so each nested array/object/number subtree is serialized at most once instead
 * of O(depth * subtreeSize) times across recursive array alignments.
 */
function createKeyCache(): (value: JsonValue) => string {
  const cache = new WeakMap<object, string>();
  const keyOf = (value: JsonValue): string => {
    if (value === null) return 'null';
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'string') return JSON.stringify(value);
    const cached = cache.get(value);
    if (cached !== undefined) return cached;
    let result: string;
    if (value instanceof JsonNumber) {
      result = `#${canonicalNumber(value.raw)}`;
    } else if (Array.isArray(value)) {
      const parts = new Array<string>(value.length);
      for (let i = 0; i < value.length; i++) parts[i] = keyOf(value[i] ?? null);
      result = `[${parts.join(',')}]`;
    } else {
      const keys = [...value.keys()].sort(compareCodeUnits);
      const parts = new Array<string>(keys.length);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i] as string;
        parts[i] = `${JSON.stringify(key)}:${keyOf(value.get(key) ?? null)}`;
      }
      result = `{${parts.join(',')}}`;
    }
    cache.set(value, result);
    return result;
  };
  return keyOf;
}

/**
 * Lists what changed from `a` to `b`. Objects are compared key by key, in any
 * order; numbers by value (1.0 equals 1); arrays by position, or by matching
 * equal items first (a longest common subsequence via Myers diff) when `arrays` is 'match'.
 */
export function diffJson(a: JsonValue, b: JsonValue, arrays: Options['arrays']): DiffResult {
  const changes: Change[] = [];
  let fellBack = false;
  let stepsLeft = MAX_MYERS_STEPS_TOTAL;
  const path: PathSegment[] = [];
  const keyOf = createKeyCache();

  const at = (segment: PathSegment) => [...path, segment];

  const compare = (x: JsonValue, y: JsonValue) => {
    if (x === y) return;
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
      else compareByIndex(x, y, 0, 0, x.length, y.length);
      return;
    }
    if (!sameScalar(x, y)) changes.push({ kind: 'changed', path: [...path], before: x, after: y });
  };

  const compareByIndex = (
    x: JsonValue[],
    y: JsonValue[],
    xi: number,
    yi: number,
    xEnd: number,
    yEnd: number,
  ) => {
    const n = Math.max(xEnd - xi, yEnd - yi);
    for (let k = 0; k < n; k++) {
      const i = xi + k;
      const j = yi + k;
      if (i < xEnd && j < yEnd) {
        path.push(j);
        compare(x[i] ?? null, y[j] ?? null);
        path.pop();
      } else if (i < xEnd) changes.push({ kind: 'removed', path: at(i), before: x[i] ?? null });
      else if (j < yEnd) changes.push({ kind: 'added', path: at(j), after: y[j] ?? null });
    }
  };

  /** Compares unmatched runs: pairs them up by position, the rest added or removed. */
  const flushGap = (x: JsonValue[], y: JsonValue[], removed: number[], added: number[]) => {
    if (removed.length === 0 && added.length === 0) return;
    const paired = Math.min(removed.length, added.length);
    for (let k = 0; k < paired; k++) {
      const j = added[k] as number;
      path.push(j);
      compare(x[removed[k] as number] ?? null, y[j] ?? null);
      path.pop();
    }
    for (let k = paired; k < removed.length; k++) {
      const i = removed[k] as number;
      changes.push({ kind: 'removed', path: at(i), before: x[i] ?? null });
    }
    for (let k = paired; k < added.length; k++) {
      const j = added[k] as number;
      changes.push({ kind: 'added', path: at(j), after: y[j] ?? null });
    }
    removed.length = 0;
    added.length = 0;
  };

  const compareMatched = (x: JsonValue[], y: JsonValue[]) => {
    const xKeys = new Array<string>(x.length);
    for (let i = 0; i < x.length; i++) xKeys[i] = keyOf(x[i] ?? null);
    const yKeys = new Array<string>(y.length);
    for (let j = 0; j < y.length; j++) yKeys[j] = keyOf(y[j] ?? null);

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
    if (n === 0) {
      for (let j = 0; j < m; j++) {
        changes.push({ kind: 'added', path: at(start + j), after: y[start + j] ?? null });
      }
      return;
    }
    if (m === 0) {
      for (let i = 0; i < n; i++) {
        changes.push({ kind: 'removed', path: at(start + i), before: x[start + i] ?? null });
      }
      return;
    }

    const maxD = Math.min(n + m, MAX_EDIT_DISTANCE);
    if (Math.abs(n - m) > maxD) {
      fellBack = true;
      compareByIndex(x, y, start, start, xEnd, yEnd);
      return;
    }

    // Myers O((N + M) * D) shortest edit script with compact per-d diagonal snapshots.
    const offset = maxD;
    const v = new Int32Array(2 * maxD + 1);
    const trace: Int32Array[] = [];
    let foundD = -1;

    for (let d = 0; d <= maxD; d++) {
      stepsLeft -= d + 1;
      if (stepsLeft < 0) break;

      if (d === 0) {
        // Common prefix is already trimmed, so the d=0 snake ends at (0, 0).
        v[offset] = 0;
        trace.push(Int32Array.of(0));
        continue;
      }

      const snap = new Int32Array(d + 1);
      let reached = false;
      for (let k = -d; k <= d; k += 2) {
        let px: number;
        if (
          k === -d ||
          (k !== d && (v[offset + k - 1] as number) < (v[offset + k + 1] as number))
        ) {
          px = v[offset + k + 1] as number;
        } else {
          px = (v[offset + k - 1] as number) + 1;
        }
        let py = px - k;
        while (px < n && py < m && xKeys[start + px] === yKeys[start + py]) {
          px++;
          py++;
        }
        v[offset + k] = px;
        snap[(k + d) >> 1] = px;
        if (px === n && py === m) {
          reached = true;
          break;
        }
      }
      trace.push(snap);
      if (reached) {
        foundD = d;
        break;
      }
    }

    if (foundD < 0) {
      fellBack = true;
      compareByIndex(x, y, start, start, xEnd, yEnd);
      return;
    }

    // Backtrack the exact shortest edit script of length foundD.
    const editIsAdd = new Uint8Array(foundD);
    const editPos = new Int32Array(foundD);
    let cx = n;
    let cy = m;
    for (let d = foundD; d > 0; d--) {
      const prev = trace[d - 1]!;
      const k = cx - cy;
      let prevK: number;
      if (
        k === -d ||
        (k !== d && (prev[(k - 1 + d - 1) >> 1] as number) < (prev[(k + 1 + d - 1) >> 1] as number))
      ) {
        prevK = k + 1;
      } else {
        prevK = k - 1;
      }
      const prevX = prev[(prevK + d - 1) >> 1] as number;
      const prevY = prevX - prevK;
      if (prevK === k + 1) {
        editIsAdd[d - 1] = 1;
        editPos[d - 1] = prevY;
      } else {
        editIsAdd[d - 1] = 0;
        editPos[d - 1] = prevX;
      }
      cx = prevX;
      cy = prevY;
    }

    const removed: number[] = [];
    const added: number[] = [];
    let i = 0;
    let j = 0;
    for (let e = 0; e < foundD; e++) {
      if (editIsAdd[e] === 0) {
        const pos = editPos[e] as number;
        if (pos > i) {
          flushGap(x, y, removed, added);
          j += pos - i;
          i = pos;
        }
        removed.push(start + i);
        i++;
      } else {
        const pos = editPos[e] as number;
        if (pos > j) {
          flushGap(x, y, removed, added);
          i += pos - j;
          j = pos;
        }
        added.push(start + j);
        j++;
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
