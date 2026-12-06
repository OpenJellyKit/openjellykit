import {
  columnName,
  readWorkbook,
  writeWorkbook,
  type SheetTable,
  type WorkbookFormat,
} from '@/engines/spreadsheet-workbook';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Most rows and columns drawn for one sheet. A table this size still scrolls smoothly. */
export const PREVIEW_ROWS = 500;
export const PREVIEW_COLUMNS = 52;
/** Longest cell text drawn in full. */
export const PREVIEW_CELL_CHARS = 300;

export type SheetPreview = {
  name: string;
  hidden: boolean;
  rowCount: number;
  columnCount: number;
  formulas: number;
  uncalculated: number;
  merges: number;
  /** At most PREVIEW_ROWS rows of at most PREVIEW_COLUMNS cells. */
  rows: string[][];
  /** Some cell in the preview was cut to PREVIEW_CELL_CHARS. */
  cutCells: boolean;
};

export type WorkbookPreview = { format: WorkbookFormat; sheets: SheetPreview[] };

/** Cuts text to `max` characters without splitting a character, marking the cut. */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = '';
  for (const char of text) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return `${out}…`;
}

/** The part of a sheet that is drawn, with the facts about the whole of it. */
export function previewSheet(sheet: SheetTable): SheetPreview {
  let cutCells = false;
  const rows = sheet.rows.slice(0, PREVIEW_ROWS).map((row) =>
    row.slice(0, PREVIEW_COLUMNS).map((cell) => {
      const cut = cutText(cell, PREVIEW_CELL_CHARS);
      if (cut !== cell) cutCells = true;
      return cut;
    }),
  );
  return {
    name: sheet.name,
    hidden: sheet.hidden,
    rowCount: sheet.rows.length,
    columnCount: sheet.width,
    formulas: sheet.formulas,
    uncalculated: sheet.uncalculated,
    merges: sheet.merges,
    rows,
    cutCells,
  };
}

/** Reads a workbook and keeps what the viewer draws. */
export async function previewWorkbook(
  bytes: Uint8Array,
  values: Options['values'],
): Promise<WorkbookPreview> {
  const book = await readWorkbook(bytes, { values });
  return { format: book.format, sheets: book.sheets.map(previewSheet) };
}

/** A small household budget, written as a real .xlsx, for the sample button. */
export async function sampleWorkbook(): Promise<Uint8Array> {
  return writeWorkbook([
    {
      name: s.sampleBudget,
      rows: [
        [
          s.sampleMonth,
          s.sampleIncome,
          s.sampleRent,
          s.sampleGroceries,
          s.sampleTransport,
          s.sampleSaved,
        ],
        [s.sampleJanuary, 3200, 1150, 420.5, 96, 1533.5],
        [s.sampleFebruary, 3200, 1150, 388.25, 110, 1551.75],
        [s.sampleMarch, 3350, 1150, 401.8, 96, 1702.2],
        [s.sampleApril, 3350, 1150, 455.1, 132.4, 1612.5],
      ],
    },
    { name: s.sampleNotesSheet, rows: [[s.sampleNote], [s.sampleNote1], [s.sampleNote2]] },
  ]);
}

const FORMAT_LABEL: Record<WorkbookFormat, string> = {
  xlsx: s.formatXlsx,
  xls: s.formatXls,
  ods: s.formatOds,
};

/** What the viewer shows for one sheet. */
export function sheetReadout(book: WorkbookPreview, index: number): Readout {
  const sheet = book.sheets[index];
  if (!sheet) return { sections: [] };
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.rows, value: formatNumber(sheet.rowCount, 0) },
        { label: s.columns, value: formatNumber(sheet.columnCount, 0) },
        { label: s.formulas, value: formatNumber(sheet.formulas, 0) },
        { label: s.sheetCount, value: formatNumber(book.sheets.length, 0) },
        { label: s.format, value: FORMAT_LABEL[book.format] },
      ],
    },
  ];
  if (sheet.hidden) sections.push({ kind: 'note', tone: 'info', text: s.hiddenNote });
  if (sheet.formulas > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.formulaNote(sheet.formulas) });
  }
  if (sheet.uncalculated > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.uncalculatedNote(sheet.uncalculated) });
  }
  if (sheet.merges > 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.mergeNote(sheet.merges) });
  }
  const shownRows = sheet.rows.length;
  const shownColumns = Math.min(sheet.columnCount, PREVIEW_COLUMNS);
  if (shownRows < sheet.rowCount || shownColumns < sheet.columnCount) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.truncatedNote(shownRows, sheet.rowCount, shownColumns, sheet.columnCount),
    });
  }
  if (sheet.cutCells) sections.push({ kind: 'note', tone: 'info', text: s.longCellNote });
  if (sheet.rowCount === 0) {
    sections.push({ kind: 'note', tone: 'neutral', text: s.emptySheetNote });
    return { summary: { tone: 'neutral', text: s.emptySummary(sheet.name) }, sections };
  }
  const columns = [s.rowHeading];
  for (let c = 0; c < shownColumns; c++) columns.push(columnName(c));
  sections.push({
    kind: 'table',
    title: s.cells,
    columns,
    rows: sheet.rows.map((row, r) => [String(r + 1), ...row]),
    numeric: [0],
  });
  return {
    summary: { tone: 'ok', text: s.summary(sheet.name, sheet.rowCount, sheet.columnCount) },
    sections,
  };
}
