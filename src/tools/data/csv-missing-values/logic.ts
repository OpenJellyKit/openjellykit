import { readGrid } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { MissingOptions } from './options';
import { s } from './strings';

export type { MissingOptions };

const PLACEHOLDERS = new Set([code`na`, code`n/a`, code`null`, code`none`, code`nan`, '-', '?']);

/** How many row numbers to list per column before saying "and N more". */
const ROWS_LISTED = 5;
/** The file is cut into this many stretches to show where the gaps fall. */
const SECTIONS = 10;
/** A readout table renders every row it gets, so very wide files are cut short. */
const COLUMNS_LISTED = 300;

export type ColumnGaps = { name: string; empty: number; firstRows: number[] };
export type Section = { from: number; to: number; empty: number };

export type MissingFacts = {
  rows: number;
  cells: number;
  emptyCells: number;
  completeRows: number;
  columns: ColumnGaps[];
  sections: Section[];
  ragged: number;
};

export function isMissing(
  cell: string,
  options: Pick<MissingOptions, 'blankIsEmpty' | 'placeholders'>,
): boolean {
  if (cell === '') return true;
  const trimmed = cell.trim();
  if (options.blankIsEmpty && trimmed === '') return true;
  return options.placeholders && PLACEHOLDERS.has(trimmed.toLowerCase());
}

export async function findMissing(text: string, options: MissingOptions): Promise<MissingFacts> {
  const grid = await readGrid(text, { delimiter: options.delimiter, header: options.header });
  if (grid.rows.length === 0) throw new ToolError(s.noRows);
  // Spreadsheet numbering: the header is row 1, so the first record is row 2.
  const offset = options.header ? 2 : 1;
  const columns: ColumnGaps[] = grid.headers.map((name) => ({ name, empty: 0, firstRows: [] }));
  const size = Math.ceil(grid.rows.length / SECTIONS);
  const sections: Section[] = [];
  for (let start = 0; start < grid.rows.length; start += size) {
    sections.push({
      from: start + offset,
      to: Math.min(start + size, grid.rows.length) - 1 + offset,
      empty: 0,
    });
  }

  let emptyCells = 0;
  let completeRows = 0;
  grid.rows.forEach((row, index) => {
    let gaps = 0;
    row.forEach((cell, column) => {
      if (!isMissing(cell, options)) return;
      gaps += 1;
      const entry = columns[column];
      if (!entry) return;
      entry.empty += 1;
      if (entry.firstRows.length < ROWS_LISTED) entry.firstRows.push(index + offset);
    });
    emptyCells += gaps;
    if (gaps === 0) completeRows += 1;
    const section = sections[Math.floor(index / size)];
    if (section) section.empty += gaps;
  });

  return {
    rows: grid.rows.length,
    cells: grid.rows.length * grid.headers.length,
    emptyCells,
    completeRows,
    columns,
    sections,
    ragged: grid.ragged,
  };
}

const share = (part: number, whole: number) => (whole === 0 ? 0 : (part / whole) * 100);

export function missingReadout(facts: MissingFacts): Readout {
  const affected = facts.columns.filter((column) => column.empty > 0).length;
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.emptyCells,
          value: formatNumber(facts.emptyCells),
          hint: s.ofCells(facts.cells),
        },
        { label: s.filled, value: s.percent(100 - share(facts.emptyCells, facts.cells)) },
        { label: s.rows, value: formatNumber(facts.rows) },
        { label: s.columns, value: formatNumber(facts.columns.length) },
        {
          label: s.completeRows,
          value: formatNumber(facts.completeRows),
          hint: s.percent(share(facts.completeRows, facts.rows)),
        },
      ],
    },
    {
      kind: 'table',
      title: s.byColumn,
      columns: [s.column, s.empty, s.emptyShare, s.firstRows],
      numeric: [1, 2],
      rows: facts.columns.slice(0, COLUMNS_LISTED).map((column) => {
        const listed = column.firstRows.map((row) => formatNumber(row)).join(', ');
        const rest = column.empty - column.firstRows.length;
        return [
          column.name,
          formatNumber(column.empty),
          s.percent(share(column.empty, facts.rows)),
          rest > 0 ? s.more(listed, rest) : listed,
        ];
      }),
    },
  ];
  if (facts.sections.length > 1 && facts.emptyCells > 0) {
    sections.push({
      kind: 'table',
      title: s.bySection,
      columns: [s.section, s.empty, s.emptyShare],
      numeric: [1, 2],
      rows: facts.sections.map((section) => {
        const cells = (section.to - section.from + 1) * facts.columns.length;
        return [
          s.range(section.from, section.to),
          formatNumber(section.empty),
          s.percent(share(section.empty, cells)),
        ];
      }),
    });
  }
  if (facts.columns.length > COLUMNS_LISTED) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.columnsCut(COLUMNS_LISTED, facts.columns.length),
    });
  }
  sections.push({ kind: 'note', tone: 'info', text: s.rowNumbers });
  if (facts.ragged > 0) sections.push({ kind: 'note', tone: 'warn', text: s.ragged(facts.ragged) });

  return {
    summary:
      facts.emptyCells === 0
        ? { tone: 'ok', text: s.noneMissing(facts.rows) }
        : { tone: 'warn', text: s.someMissing(facts.emptyCells, affected, facts.columns.length) },
    sections,
  };
}

export async function inspectMissing(text: string, options: MissingOptions): Promise<Readout> {
  return missingReadout(await findMissing(text, options));
}
