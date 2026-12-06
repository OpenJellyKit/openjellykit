import { parseTable, resolveColumns, writeTable, type TableRow } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Deduplicated = { output: string; tone: 'ok' | 'info'; summary: string };

type Group = { first: TableRow; lines: number[] };

export function findDuplicates(input: string, options: Options): Deduplicated {
  const table = parseTable(input, options.delimiter, { looseSpaces: options.trim });
  const unclosed = table.issues.find((issue) => issue.kind === 'unclosed');
  if (unclosed) {
    throw new ToolError(s.unclosedQuote, {
      detail: s.unclosedDetail(unclosed.line, unclosed.column),
    });
  }
  if (table.rows.length === 0) throw new ToolError(s.noRows);

  const header = options.header ? table.rows[0] : undefined;
  const body = options.header ? table.rows.slice(1) : table.rows;
  if (body.length === 0) throw new ToolError(s.headerOnly);

  const width = header
    ? header.cells.length
    : body.reduce((max, row) => Math.max(max, row.cells.length), 0);
  const keys = resolveColumns(options.keyColumns, header?.cells ?? null, width);

  // NFC so that an accented letter typed as one character or as two compares equal.
  const normal = (cell: string) => {
    let value = cell.normalize('NFC');
    if (options.trim) value = value.trim();
    if (options.ignoreCase) value = value.toLowerCase();
    return value;
  };
  const keyOf = (row: TableRow) =>
    JSON.stringify(
      keys.length ? keys.map((index) => normal(row.cells[index] ?? '')) : row.cells.map(normal),
    );

  const groups = new Map<string, Group>();
  for (const row of body) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.lines.push(row.line);
    else groups.set(key, { first: row, lines: [row.line] });
  }

  const repeated = [...groups.values()].filter((group) => group.lines.length > 1);
  const extra = body.length - groups.size;
  const found = extra ? s.found(body.length, extra, repeated.length) : s.none(body.length);

  if (options.output === 'unique') {
    const rows = [...groups.values()].map((group) => group.first.cells);
    if (header) rows.unshift(header.cells);
    return {
      output: writeTable(rows, { delimiter: table.delimiter }),
      tone: extra ? 'ok' : 'info',
      summary: extra ? s.kept(found, groups.size) : found,
    };
  }

  const shown = keys.length ? keys : Array.from({ length: width }, (_, index) => index);
  const names = shown.map((index) => header?.cells[index] ?? s.columnName(index + 1));
  const rows = [
    [s.countColumn, s.linesColumn, ...names],
    ...repeated.map((group) => [
      String(group.lines.length),
      group.lines.join(' '),
      ...shown.map((index) => group.first.cells[index] ?? ''),
    ]),
  ];
  return {
    output: writeTable(rows, { delimiter: table.delimiter }),
    tone: extra ? 'ok' : 'info',
    summary: extra ? s.listed(found) : found,
  };
}
