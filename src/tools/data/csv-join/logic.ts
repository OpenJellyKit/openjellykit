import { readGrid, writeGrid, type Grid } from '@/engines/csv-grid';
import {
  groupRows,
  isBlankKey,
  resolveKeyColumns,
  rowKey,
  type KeyOptions,
} from '@/engines/csv-key';
import { formatNumber } from '@/lib/format';
import { isToolError, ToolError } from '@/lib/errors';
import type { JoinOptions } from './options';
import { s } from './strings';

export type { JoinOptions };

/** A joined table is held in memory twice (cells, then text); this keeps it well inside a tab. */
export const MAX_CELLS = 10_000_000;

/**
 * Few cells can still make a huge text when a long cell is repeated on many rows; past this the
 * result would stall the page that shows it, or exceed what a phone's browser can hold.
 */
export const MAX_OUTPUT_MB = 32;
const MAX_OUTPUT_CHARS = MAX_OUTPUT_MB * 1024 * 1024;

export type JoinStats = {
  outputRows: number;
  leftRows: number;
  rightRows: number;
  /** Left rows that found at least one right row. */
  matchedLeft: number;
  unmatchedLeft: number;
  unmatchedRight: number;
  /** Keys that occur on more than one row of the right table. */
  duplicateRightKeys: number;
};

export type JoinResult = { output: string; stats: JoinStats; delimiter: string };

export type JoinOutcome =
  ({ ok: true } & JoinResult) | { ok: false; message: string; detail?: string };

async function readSide(
  text: string,
  options: JoinOptions,
  label: (message: string) => string,
): Promise<Grid> {
  try {
    return await readGrid(text, { delimiter: options.delimiter, header: options.header });
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(label(error.message), { detail: error.detail });
  }
}

/** `name`, or `name_2`, `name_3`… whichever is not yet taken. */
function freeName(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let copy = 2; taken.has(candidate); copy += 1) candidate = `${name}_${copy}`;
  taken.add(candidate);
  return candidate;
}

function keyColumns(left: Grid, right: Grid, options: JoinOptions): [number[], number[]] {
  let leftRefs = options.leftKey.trim();
  if (!leftRefs) {
    const shared = left.headers.find((name) => right.headers.includes(name));
    if (shared === undefined) throw new ToolError(s.noSharedColumn);
    // Quoted so a shared name holding a comma is still read as one name.
    leftRefs = `"${shared.replace(/"/g, '""')}"`;
  }
  const rightRefs = options.rightKey.trim() || leftRefs;
  let leftKey: number[];
  let rightKey: number[];
  try {
    leftKey = resolveKeyColumns(leftRefs, left.headers);
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(s.leftProblem(error.message), { detail: error.detail });
  }
  try {
    rightKey = resolveKeyColumns(rightRefs, right.headers);
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(s.rightProblem(error.message), { detail: error.detail });
  }
  if (leftKey.length !== rightKey.length) {
    throw new ToolError(s.keyCountMismatch(leftKey.length, rightKey.length));
  }
  return [leftKey, rightKey];
}

/**
 * Joins two tables on key columns, like a database join or a spreadsheet lookup. Every left
 * column is kept, followed by the right table's columns other than its key. Where a row exists
 * only on the right, its key cells fill the left key columns. Rows whose key is empty never match.
 */
export async function joinTables(
  leftText: string,
  rightText: string,
  options: JoinOptions,
): Promise<JoinResult> {
  const left = await readSide(leftText, options, s.leftProblem);
  const right = await readSide(rightText, options, s.rightProblem);
  const [leftKey, rightKey] = keyColumns(left, right, options);
  const keyOptions: KeyOptions = { caseSensitive: options.matchCase, trim: options.trim };

  const rightKeySet = new Set(rightKey);
  const rightKept = right.headers.map((_, index) => index).filter((i) => !rightKeySet.has(i));
  const width = left.headers.length + rightKept.length;
  const rowLimit = Math.floor(MAX_CELLS / Math.max(1, width));

  const leftGroups = groupRows(left.rows, leftKey, keyOptions);
  const rightGroups = groupRows(right.rows, rightKey, keyOptions);
  let duplicateRightKeys = 0;
  for (const [key, group] of rightGroups) {
    if (key !== '' && group.length > 1) duplicateRightKeys += 1;
  }

  const out: string[][] = [];
  let chars = 0;
  const emit = (leftRow: readonly string[] | null, rightRow: readonly string[] | null) => {
    if (out.length >= rowLimit) throw new ToolError(s.tooLarge(formatNumber(MAX_CELLS)));
    let first: string[];
    if (leftRow) first = leftRow.slice();
    else {
      first = left.headers.map(() => '');
      leftKey.forEach((column, at) => {
        first[column] = rightRow?.[rightKey[at] ?? 0] ?? '';
      });
    }
    for (const index of rightKept) first.push(rightRow?.[index] ?? '');
    for (const cell of first) chars += cell.length + 1;
    if (chars > MAX_OUTPUT_CHARS) throw new ToolError(s.tooLong(MAX_OUTPUT_MB));
    out.push(first);
  };

  const matchedRight = new Uint8Array(right.rows.length);
  let matchedLeft = 0;
  const matchesOf = (
    row: readonly string[],
    columns: readonly number[],
    groups: Map<string, number[]>,
  ): number[] =>
    isBlankKey(row, columns, keyOptions)
      ? []
      : (groups.get(rowKey(row, columns, keyOptions)) ?? []);

  if (options.how === 'right') {
    const matchedLeftRows = new Uint8Array(left.rows.length);
    for (const rightRow of right.rows) {
      const matches = matchesOf(rightRow, rightKey, leftGroups);
      if (matches.length === 0) emit(null, rightRow);
      for (const index of matches) {
        matchedLeftRows[index] = 1;
        emit(left.rows[index] ?? [], rightRow);
      }
    }
    matchedLeft = matchedLeftRows.reduce((sum, flag) => sum + flag, 0);
    right.rows.forEach((row, index) => {
      if (matchesOf(row, rightKey, leftGroups).length > 0) matchedRight[index] = 1;
    });
  } else {
    for (const leftRow of left.rows) {
      const matches = matchesOf(leftRow, leftKey, rightGroups);
      if (matches.length === 0) {
        if (options.how !== 'inner') emit(leftRow, null);
        continue;
      }
      matchedLeft += 1;
      for (const index of matches) {
        matchedRight[index] = 1;
        emit(leftRow, right.rows[index] ?? []);
      }
    }
    if (options.how === 'full') {
      right.rows.forEach((row, index) => {
        if (!matchedRight[index]) emit(null, row);
      });
    }
  }

  const unmatchedRight = matchedRight.length - matchedRight.reduce((sum, flag) => sum + flag, 0);
  let header: string[] | null = null;
  if (left.original && right.original) {
    const taken = new Set<string>();
    const rightOriginal = right.original;
    header = [
      ...left.original.map((name) => freeName(name, taken)),
      ...rightKept.map((index) => freeName(rightOriginal[index] ?? '', taken)),
    ];
  }

  return {
    output: await writeGrid(header, out, left.delimiter),
    delimiter: left.delimiter,
    stats: {
      outputRows: out.length,
      leftRows: left.rows.length,
      rightRows: right.rows.length,
      matchedLeft,
      unmatchedLeft: left.rows.length - matchedLeft,
      unmatchedRight,
      duplicateRightKeys,
    },
  };
}

/**
 * The same, with expected failures returned as data: this runs in a worker, and an error thrown
 * there loses its detail on the way back.
 */
export async function joinOutcome(
  leftText: string,
  rightText: string,
  options: JoinOptions,
): Promise<JoinOutcome> {
  try {
    return { ok: true, ...(await joinTables(leftText, rightText, options)) };
  } catch (error) {
    if (!isToolError(error)) throw error;
    return { ok: false, message: error.message, detail: error.detail };
  }
}

/** The sentences that describe a join, for the status line under the result. */
export function describeJoin(stats: JoinStats): string[] {
  const lines = [
    s.summary(stats.outputRows, stats.matchedLeft, stats.leftRows),
    s.unmatched(stats.unmatchedLeft, stats.unmatchedRight),
  ];
  if (stats.duplicateRightKeys > 0) lines.push(s.duplicates(stats.duplicateRightKeys));
  return lines;
}
