import { readGrid, writeGrid, type Grid } from '@/engines/csv-grid';
import {
  groupRows,
  normalizeCell,
  resolveKeyColumns,
  rowKey,
  type KeyOptions,
} from '@/engines/csv-key';
import { isToolError, ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { DiffOptions } from './options';
import { s } from './strings';

export type { DiffOptions };

/** Changes listed in the on-page table; the downloaded report has every one. */
export const SHOWN_CHANGES = 500;

export type Change =
  | { kind: 'added' | 'removed'; key: string; cells: string[] }
  | { kind: 'changed'; key: string; column: string; before: string; after: string };

export type TableDiff = {
  changes: Change[];
  added: number;
  removed: number;
  changedRows: number;
  unchanged: number;
  changedCells: number;
  /** Columns only in the original table, and only in the changed one. */
  removedColumns: string[];
  addedColumns: string[];
  duplicateKeys: number;
};

export type DiffOutcome =
  | { ok: true; readout: Readout; report: string | null }
  | { ok: false; message: string; detail?: string };

async function readSide(
  text: string,
  options: DiffOptions,
  label: (message: string) => string,
): Promise<Grid> {
  try {
    return await readGrid(text, { delimiter: options.delimiter, header: options.header });
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(label(error.message), { detail: error.detail });
  }
}

/** Where each original column is in the changed table, or -1. By name with a header, else by position. */
function columnMap(before: Grid, after: Grid, header: boolean): number[] {
  if (!header) return before.headers.map((_, index) => (index < after.headers.length ? index : -1));
  const at = new Map(after.headers.map((name, index) => [name, index]));
  return before.headers.map((name) => at.get(name) ?? -1);
}

/**
 * Compares two versions of a table. Rows are matched by the key columns (or by position when no
 * key is named); matched rows are compared cell by cell in the columns both tables have.
 */
export async function diffTables(
  beforeText: string,
  afterText: string,
  options: DiffOptions,
): Promise<TableDiff> {
  const before = await readSide(beforeText, options, s.beforeProblem);
  const after = await readSide(afterText, options, s.afterProblem);
  const keyOptions: KeyOptions = { caseSensitive: !options.ignoreCase, trim: options.trim };
  const map = columnMap(before, after, options.header);
  const mappedAfter = new Set(map);
  const removedColumns = before.headers.filter((_, index) => map[index] === -1);
  const addedColumns = after.headers.filter((_, index) => !mappedAfter.has(index));

  let beforeKey: number[] | null = null;
  let afterKey: number[] = [];
  if (options.key.trim()) {
    try {
      beforeKey = resolveKeyColumns(options.key, before.headers);
    } catch (error) {
      if (!isToolError(error)) throw error;
      throw new ToolError(s.beforeProblem(error.message), { detail: error.detail });
    }
    afterKey = beforeKey.map((index) => {
      const found = map[index] ?? -1;
      if (found < 0) throw new ToolError(s.keyMissingAfter(before.headers[index] ?? ''));
      return found;
    });
  }

  const pairs: [number | null, number | null][] = [];
  let duplicateKeys = 0;
  if (beforeKey) {
    const beforeGroups = groupRows(before.rows, beforeKey, keyOptions);
    const afterGroups = groupRows(after.rows, afterKey, keyOptions);
    const duplicated = new Set<string>();
    for (const groups of [beforeGroups, afterGroups]) {
      for (const [key, rows] of groups) if (rows.length > 1) duplicated.add(key);
    }
    duplicateKeys = duplicated.size;
    const taken = new Map<string, number>();
    const matched = new Uint8Array(after.rows.length);
    before.rows.forEach((row, index) => {
      const key = rowKey(row, beforeKey, keyOptions);
      const candidates = afterGroups.get(key) ?? [];
      const used = taken.get(key) ?? 0;
      const partner = candidates[used];
      if (partner === undefined) pairs.push([index, null]);
      else {
        taken.set(key, used + 1);
        matched[partner] = 1;
        pairs.push([index, partner]);
      }
    });
    after.rows.forEach((_, index) => {
      if (!matched[index]) pairs.push([null, index]);
    });
  } else {
    const longest = Math.max(before.rows.length, after.rows.length);
    for (let index = 0; index < longest; index += 1) {
      pairs.push([
        index < before.rows.length ? index : null,
        index < after.rows.length ? index : null,
      ]);
    }
  }

  const describeKey = (row: readonly string[], columns: number[] | null, index: number) =>
    columns ? columns.map((column) => row[column] ?? '').join(' | ') : s.rowNumber(index + 1);

  const result: TableDiff = {
    changes: [],
    added: 0,
    removed: 0,
    changedRows: 0,
    unchanged: 0,
    changedCells: 0,
    removedColumns,
    addedColumns,
    duplicateKeys,
  };
  for (const [b, a] of pairs) {
    const beforeRow = b === null ? null : before.rows[b];
    const afterRow = a === null ? null : after.rows[a];
    if (beforeRow && afterRow && b !== null) {
      let differs = false;
      const key = describeKey(beforeRow, beforeKey, b);
      map.forEach((afterIndex, beforeIndex) => {
        if (afterIndex < 0) return;
        const was = beforeRow[beforeIndex] ?? '';
        const now = afterRow[afterIndex] ?? '';
        if (normalizeCell(was, keyOptions) === normalizeCell(now, keyOptions)) return;
        differs = true;
        result.changedCells += 1;
        result.changes.push({
          kind: 'changed',
          key,
          column: before.headers[beforeIndex] ?? '',
          before: was,
          after: now,
        });
      });
      if (differs) result.changedRows += 1;
      else result.unchanged += 1;
    } else if (beforeRow && b !== null) {
      result.removed += 1;
      result.changes.push({
        kind: 'removed',
        key: describeKey(beforeRow, beforeKey, b),
        cells: beforeRow,
      });
    } else if (afterRow && a !== null) {
      result.added += 1;
      result.changes.push({
        kind: 'added',
        key: describeKey(afterRow, beforeKey ? afterKey : null, a),
        cells: afterRow,
      });
    }
  }
  return result;
}

function kindLabel(kind: Change['kind']): string {
  return kind === 'added' ? s.kindAdded : kind === 'removed' ? s.kindRemoved : s.kindChanged;
}

function changeRow(change: Change): string[] {
  if (change.kind === 'changed') {
    return [kindLabel(change.kind), change.key, change.column, change.before, change.after];
  }
  const whole = change.cells.join(' | ');
  return change.kind === 'added'
    ? [kindLabel(change.kind), change.key, '', '', whole]
    : [kindLabel(change.kind), change.key, '', whole, ''];
}

export function buildReadout(diff: TableDiff): Readout {
  const total = diff.changes.length;
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.changedRows,
          value: formatNumber(diff.changedRows),
          hint: s.changedCells(diff.changedCells),
        },
        { label: s.addedRows, value: formatNumber(diff.added) },
        { label: s.removedRows, value: formatNumber(diff.removed) },
        { label: s.unchangedRows, value: formatNumber(diff.unchanged) },
      ],
    },
  ];
  if (diff.addedColumns.length > 0 || diff.removedColumns.length > 0) {
    const rows = [];
    if (diff.removedColumns.length > 0) {
      rows.push({
        label: s.removedColumns,
        value: diff.removedColumns.join(', '),
        tone: 'danger' as const,
      });
    }
    if (diff.addedColumns.length > 0) {
      rows.push({
        label: s.addedColumns,
        value: diff.addedColumns.join(', '),
        tone: 'ok' as const,
      });
    }
    sections.push({ kind: 'rows', title: s.columnsTitle, rows });
    sections.push({ kind: 'note', tone: 'info', text: s.columnsNotCompared });
  }
  if (diff.duplicateKeys > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.duplicateKeys(diff.duplicateKeys) });
  }
  if (total > 0) {
    sections.push({
      kind: 'table',
      title: s.changesTitle,
      columns: [s.colChange, s.colKey, s.colColumn, s.colBefore, s.colAfter],
      rows: diff.changes.slice(0, SHOWN_CHANGES).map(changeRow),
    });
    if (total > SHOWN_CHANGES) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.firstShown(SHOWN_CHANGES, total),
      });
    }
  }
  const differences =
    diff.added +
    diff.removed +
    diff.changedCells +
    diff.addedColumns.length +
    diff.removedColumns.length;
  return {
    summary:
      differences === 0
        ? { tone: 'ok', text: s.identical }
        : { tone: 'warn', text: s.found(differences) },
    sections,
  };
}

/** Every change as CSV: change, key, column, before, after. */
export async function buildReport(diff: TableDiff): Promise<string> {
  return writeGrid(
    [s.reportChange, s.reportKey, s.reportColumn, s.reportBefore, s.reportAfter],
    diff.changes.map(changeRow),
    ',',
  );
}

/**
 * Compares and builds the readout and report, with expected failures returned as data: this runs
 * in a worker, and an error thrown there loses its detail on the way back.
 */
export async function compareTables(
  beforeText: string,
  afterText: string,
  options: DiffOptions,
): Promise<DiffOutcome> {
  try {
    const diff = await diffTables(beforeText, afterText, options);
    return {
      ok: true,
      readout: buildReadout(diff),
      report: diff.changes.length > 0 ? await buildReport(diff) : null,
    };
  } catch (error) {
    if (!isToolError(error)) throw error;
    return { ok: false, message: error.message, detail: error.detail };
  }
}
