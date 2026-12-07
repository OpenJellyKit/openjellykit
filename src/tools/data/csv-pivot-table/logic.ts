import { findColumn, readGrid, splitColumnList } from '@/engines/csv-grid';
import { sum } from '@/engines/descriptive-stats';
import {
  MAX_CELLS,
  writeAscii,
  writeDelimited,
  writeMarkdown,
  type TableToWrite,
} from '@/engines/table-formats';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

/** Most distinct values the column grouping may have. */
export const MAX_PIVOT_COLUMNS = 1000;

const PLAIN = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i;
const GROUPED = /^[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

/**
 * Reads a cell as a number: plain or exponent notation, thousands separated by commas, an
 * optional leading currency sign, a Unicode minus. Null for an empty cell, NaN for text.
 */
export function readNumber(cell: string): number | null {
  const text = cell
    .trim()
    .replace(/−/g, '-')
    .replace(/^([-+]?)[$€£¥]\s?/, '$1');
  if (text === '') return null;
  if (PLAIN.test(text)) return Number(text);
  if (GROUPED.test(text)) return Number(text.replace(/,/g, ''));
  return Number.NaN;
}

/** A figure without float noise: 0.1 + 0.2 is written 0.3. */
export function formatFigure(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return String(Number(value.toPrecision(15)));
}

type Cell = { rows: number; filled: number; numbers: number[] };

function newCell(): Cell {
  return { rows: 0, filled: 0, numbers: [] };
}

function slot(map: Map<string, Cell>, key: string): Cell {
  let cell = map.get(key);
  if (!cell) {
    cell = newCell();
    map.set(key, cell);
  }
  return cell;
}

function settle(
  cell: Cell | undefined,
  aggregate: Options['aggregate'],
  counting: 'rows' | 'filled',
): string {
  if (!cell) return '';
  if (aggregate === 'count') return String(counting === 'rows' ? cell.rows : cell.filled);
  if (cell.numbers.length === 0) return '';
  if (aggregate === 'sum') return formatFigure(sum(cell.numbers));
  if (aggregate === 'average') return formatFigure(sum(cell.numbers) / cell.numbers.length);
  let best = cell.numbers[0] ?? 0;
  for (const n of cell.numbers) if (aggregate === 'min' ? n < best : n > best) best = n;
  return formatFigure(best);
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function compareKeys(a: readonly string[], b: readonly string[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? '';
    const y = b[i] ?? '';
    // Blank groups go last.
    if (x === '' && y !== '') return 1;
    if (y === '' && x !== '') return -1;
    const order = collator.compare(x, y) || (x < y ? -1 : x > y ? 1 : 0);
    if (order !== 0) return order;
  }
  return 0;
}

export type PivotResult = {
  output: string;
  summary: string;
  warnings: string[];
  /** Header and rows of the pivot table, as written. */
  table: TableToWrite;
};

const AGGREGATE_NAMES: Record<Options['aggregate'], () => string> = {
  sum: () => s.sum,
  count: () => s.count,
  average: () => s.average,
  min: () => s.min,
  max: () => s.max,
};

export async function pivot(input: string, options: Options): Promise<PivotResult> {
  const grid = await readGrid(input, { delimiter: options.delimiter, header: options.header });
  const { headers } = grid;
  if (grid.rows.length === 0) throw new ToolError(s.noRows);
  const warnings: string[] = [];
  if (grid.ragged > 0) warnings.push(s.ragged(grid.ragged));

  const rowRefs = splitColumnList(options.rows);
  const rowColumns = rowRefs.length > 0 ? rowRefs.map((ref) => findColumn(ref, headers)) : [0];
  const colColumns = splitColumnList(options.columns).map((ref) => findColumn(ref, headers));
  const grouping = new Set([...rowColumns, ...colColumns]);

  let aggregate = options.aggregate;
  let valueColumn: number | null = null;
  if (options.values.trim()) {
    valueColumn = findColumn(options.values, headers);
  } else if (aggregate !== 'count') {
    for (let c = headers.length - 1; c >= 0; c -= 1) {
      if (grouping.has(c)) continue;
      let numbers = 0;
      let text = 0;
      for (const row of grid.rows) {
        const n = readNumber(row[c] ?? '');
        if (n === null) continue;
        if (Number.isNaN(n)) {
          text += 1;
          break;
        }
        numbers += 1;
      }
      if (numbers > 0 && text === 0) {
        valueColumn = c;
        break;
      }
    }
    if (valueColumn === null) {
      aggregate = 'count';
      warnings.push(s.noNumericColumn);
    }
  }
  if (valueColumn !== null && grouping.has(valueColumn)) {
    throw new ToolError(s.sameColumn(headers[valueColumn] ?? ''));
  }

  const rowKeys = new Map<string, string[]>();
  const colKeys = new Map<string, string[]>();
  const cells = new Map<string, Cell>();
  const rowTotals = new Map<string, Cell>();
  const colTotals = new Map<string, Cell>();
  const grand = newCell();
  let skipped = 0;
  const SEP = '\u0000';

  for (const row of grid.rows) {
    const rKey = rowColumns.map((c) => row[c] ?? '');
    const cKey = colColumns.map((c) => row[c] ?? '');
    const r = rKey.join(SEP);
    const c = cKey.join(SEP);
    if (!rowKeys.has(r)) rowKeys.set(r, rKey);
    if (!colKeys.has(c)) {
      colKeys.set(c, cKey);
      if (colKeys.size > MAX_PIVOT_COLUMNS) {
        throw new ToolError(s.tooManyColumns(formatNumber(MAX_PIVOT_COLUMNS, 0)));
      }
    }
    const raw = valueColumn === null ? '' : (row[valueColumn] ?? '');
    const n = valueColumn === null ? null : readNumber(raw);
    if (n !== null && Number.isNaN(n)) skipped += 1;
    const targets = [
      slot(cells, `${r}${SEP}${SEP}${c}`),
      slot(rowTotals, r),
      slot(colTotals, c),
      grand,
    ];
    for (const target of targets) {
      target.rows += 1;
      if (raw.trim() !== '') target.filled += 1;
      if (n !== null && !Number.isNaN(n)) target.numbers.push(n);
    }
  }

  const valueName = valueColumn === null ? '' : (headers[valueColumn] ?? '');
  if (aggregate !== 'count' && grand.numbers.length === 0)
    throw new ToolError(s.noNumbers(valueName));
  if (aggregate !== 'count' && skipped > 0) warnings.push(s.skipped(skipped, valueName));

  const counting = valueColumn === null ? 'rows' : 'filled';
  const what =
    aggregate === 'count' && valueColumn === null
      ? s.countOfRows
      : s.aggregateOf(AGGREGATE_NAMES[aggregate](), valueName);
  const sortedRows = [...rowKeys.entries()].sort((a, b) => compareKeys(a[1], b[1]));
  const sortedCols = [...colKeys.entries()].sort((a, b) => compareKeys(a[1], b[1]));
  const pivoted = colColumns.length > 0;
  const width = rowColumns.length + (pivoted ? sortedCols.length + (options.totals ? 1 : 0) : 1);
  if ((sortedRows.length + 2) * width > MAX_CELLS) {
    throw new ToolError(s.tooManyCells(formatNumber(MAX_CELLS, 0)));
  }

  const label = (key: readonly string[]) => key.map((part) => part || s.blankGroup).join(' / ');
  const tableHeaders = [
    ...rowColumns.map((c) => headers[c] ?? ''),
    ...(pivoted ? sortedCols.map(([, key]) => label(key)) : [what]),
    ...(pivoted && options.totals ? [s.total] : []),
  ];
  const rows = sortedRows.map(([r, key]) => [
    ...key.map((part) => part || s.blankGroup),
    ...(pivoted
      ? sortedCols.map(([c]) => settle(cells.get(`${r}${SEP}${SEP}${c}`), aggregate, counting))
      : [settle(rowTotals.get(r), aggregate, counting)]),
    ...(pivoted && options.totals ? [settle(rowTotals.get(r), aggregate, counting)] : []),
  ]);
  if (options.totals) {
    rows.push([
      s.total,
      ...rowColumns.slice(1).map(() => ''),
      ...(pivoted ? sortedCols.map(([c]) => settle(colTotals.get(c), aggregate, counting)) : []),
      settle(grand, aggregate, counting),
    ]);
  }

  const table: TableToWrite = { headers: tableHeaders, rows };
  const right = tableHeaders.map((_, i) => (i < rowColumns.length ? null : ('right' as const)));
  const output =
    options.output === 'markdown'
      ? writeMarkdown(tableHeaders, rows, { alignments: right })
      : options.output === 'text'
        ? writeAscii(table, { alignments: right })
        : writeDelimited(table, options.output === 'tsv' ? 'tab' : 'comma');

  return {
    output,
    summary: s.summary(sortedRows.length, pivoted ? sortedCols.length : 0, what),
    warnings,
    table,
  };
}
