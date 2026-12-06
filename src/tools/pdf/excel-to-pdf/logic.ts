/**
 * The tool's work: which sheets and cells are printed, the limits, the conversion, and what is
 * said about it. Pure apart from the libraries loaded on first use; runs in the tool's worker.
 */
import { composePages, mmToPoints, paperPoints, type FontLoader } from '@/engines/pdf-compose';
import { PAPER_SIZES } from '@/engines/paper-size';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { planSheets, type LayoutReport, type Table, type TableRow } from './layout';
import type { Options } from './options';
import {
  columnLetters,
  formatCount,
  MAX_CELLS,
  MAX_CHARACTERS,
  MAX_COLUMNS,
  MAX_PAGES,
  MAX_ROWS,
  type Book,
  type Extras,
  type RawSheet,
  type SourceKind,
  type Encoding,
} from './read';
import { s } from './strings';

export { readBook } from './read';

// ---------------------------------------------------------------------------
// What the file holds

export type SheetSummary = {
  name: string;
  hidden: boolean;
  /** Rows and columns from the first cell with text to the last. */
  rows: number;
  columns: number;
  hiddenRows: number;
  hiddenColumns: number;
  merges: number;
  formulasWithoutValue: number;
  tooManyRows: boolean;
};

export type BookSummary = {
  kind: SourceKind;
  sheets: SheetSummary[];
  extras: Extras;
  encoding?: Encoding;
  delimiter?: string;
};

type Span = { top: number; bottom: number; left: number; right: number };

/** Where the text of a sheet is, counting only the rows and columns `keep` allows. */
function spanOf(
  sheet: RawSheet,
  keepRow: (row: number) => boolean,
  keepColumn: (column: number) => boolean,
): Span | null {
  let span: Span | null = null;
  sheet.rows.forEach((row, rowIndex) => {
    if (!row || !keepRow(rowIndex)) return;
    row.cells.forEach((text, column) => {
      if (!text || !keepColumn(column)) return;
      if (!span) span = { top: rowIndex, bottom: rowIndex, left: column, right: column };
      else {
        span.bottom = rowIndex;
        span.left = Math.min(span.left, column);
        span.right = Math.max(span.right, column);
      }
    });
  });
  return span;
}

function countWithText(sheet: RawSheet, rows: ReadonlySet<number>): number {
  let count = 0;
  for (const row of rows) if (sheet.rows[row]?.cells.some(Boolean)) count += 1;
  return count;
}

function countColumnsWithText(sheet: RawSheet, columns: ReadonlySet<number>): number {
  let count = 0;
  for (const column of columns) {
    if (sheet.rows.some((row) => Boolean(row?.cells[column]))) count += 1;
  }
  return count;
}

export function summarizeBook(book: Book): BookSummary {
  return {
    kind: book.kind,
    encoding: book.encoding,
    delimiter: book.delimiter,
    extras: book.extras,
    sheets: book.sheets.map((sheet) => {
      const span = spanOf(
        sheet,
        () => true,
        () => true,
      );
      return {
        name: sheet.name,
        hidden: sheet.hidden,
        rows: span ? span.bottom - span.top + 1 : 0,
        columns: span ? span.right - span.left + 1 : 0,
        hiddenRows: countWithText(sheet, sheet.hiddenRows),
        hiddenColumns: countColumnsWithText(sheet, sheet.hiddenColumns),
        merges: sheet.merges,
        formulasWithoutValue: sheet.formulasWithoutValue,
        tooManyRows: sheet.truncated,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Which sheets, rows and columns are printed

/**
 * The sheets a list names: 1-based positions ("2"), ranges ("2-4") and names (exact, then
 * ignoring case), separated by commas or semicolons. In the order given, without repeats.
 */
export function parseSheetList(text: string, names: readonly string[]): number[] {
  const chosen: number[] = [];
  const add = (index: number) => {
    if (!chosen.includes(index)) chosen.push(index);
  };
  for (const raw of text.split(/[,;]/)) {
    const item = raw.trim();
    if (item === '') continue;
    const exact = names.indexOf(item);
    if (exact >= 0) {
      add(exact);
      continue;
    }
    const loose = names.findIndex((name) => name.trim().toLowerCase() === item.toLowerCase());
    if (loose >= 0) {
      add(loose);
      continue;
    }
    const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(item);
    const single = /^\d+$/.test(item) ? Number(item) : null;
    const from = range ? Number(range[1]) : single;
    const to = range ? Number(range[2]) : single;
    if (from !== null && to !== null && from >= 1 && to >= from && to <= names.length) {
      for (let position = from; position <= to; position += 1) add(position - 1);
      continue;
    }
    throw new ToolError(s.unknownSheet(item), {
      detail: s.sheetsAre(names.map((name, index) => s.numberedSheet(index + 1, name)).join(', ')),
    });
  }
  if (chosen.length === 0) throw new ToolError(s.listSheets);
  return chosen;
}

export type Selection = {
  tables: Table[];
  /** Empty sheets that were passed over. */
  skippedEmpty: string[];
  hiddenSheetsLeftOut: number;
  hiddenRowsLeftOut: number;
  hiddenColumnsLeftOut: number;
  merges: number;
  formulasWithoutValue: { name: string; count: number }[];
};

function tableOf(
  sheet: RawSheet,
  includeHidden: boolean,
  letters: boolean,
  label: string,
): { table: Table | null; hiddenRows: number; hiddenColumns: number } {
  const keepRow = (row: number) => includeHidden || !sheet.hiddenRows.has(row);
  const keepColumn = (column: number) => includeHidden || !sheet.hiddenColumns.has(column);
  const hiddenRows = includeHidden ? 0 : countWithText(sheet, sheet.hiddenRows);
  const hiddenColumns = includeHidden ? 0 : countColumnsWithText(sheet, sheet.hiddenColumns);
  if (sheet.truncated) {
    throw new ToolError(s.sheetTooManyRows(label, formatCount(MAX_ROWS)), {
      detail: s.tooManyRowsDetail,
    });
  }
  const span = spanOf(sheet, keepRow, keepColumn);
  if (!span) return { table: null, hiddenRows, hiddenColumns };
  const columns: number[] = [];
  for (let column = span.left; column <= span.right; column += 1) {
    if (keepColumn(column)) columns.push(column);
  }
  if (columns.length > MAX_COLUMNS) {
    throw new ToolError(
      s.tooManyColumns(label, formatCount(columns.length), formatCount(MAX_COLUMNS)),
      { detail: s.tooManyColumnsDetail },
    );
  }
  const rows: TableRow[] = [];
  for (let rowIndex = span.top; rowIndex <= span.bottom; rowIndex += 1) {
    if (!keepRow(rowIndex)) continue;
    const raw = sheet.rows[rowIndex];
    const row: TableRow = {
      cells: columns.map((column) => raw?.cells[column] ?? ''),
      source: rowIndex + 1,
    };
    if (raw?.numeric) {
      const numeric = new Set<number>();
      columns.forEach((column, position) => {
        if (raw.numeric?.has(column)) numeric.add(position);
      });
      row.numeric = numeric;
    }
    rows.push(row);
    if (rows.length > MAX_ROWS) {
      throw new ToolError(s.sheetTooManyRows(label, formatCount(MAX_ROWS)), {
        detail: s.tooManyRowsDetail,
      });
    }
  }
  return {
    table: {
      name: sheet.name,
      columnNames: columns.map((column) => (letters ? columnLetters(column) : String(column + 1))),
      rows,
    },
    hiddenRows,
    hiddenColumns,
  };
}

export function selectTables(book: Book, options: Options, fileName: string): Selection {
  const names = book.sheets.map((sheet) => sheet.name);
  const workbook = book.kind === 'xlsx' || book.kind === 'xls' || book.kind === 'ods';
  let indexes: number[];
  let hiddenSheetsLeftOut = 0;
  if (!workbook || options.sheets !== 'chosen') {
    indexes = [];
    book.sheets.forEach((sheet, index) => {
      if (sheet.hidden && !options.includeHidden) hiddenSheetsLeftOut += 1;
      else indexes.push(index);
    });
    if (indexes.length === 0) throw new ToolError(s.allHidden);
  } else {
    indexes = parseSheetList(options.sheetList, names);
  }

  const selection: Selection = {
    tables: [],
    skippedEmpty: [],
    hiddenSheetsLeftOut,
    hiddenRowsLeftOut: 0,
    hiddenColumnsLeftOut: 0,
    merges: 0,
    formulasWithoutValue: [],
  };
  const first = workbook && options.sheets === 'first';
  for (const index of indexes) {
    const sheet = book.sheets[index] as RawSheet;
    const label = sheet.name || fileName;
    const { table, hiddenRows, hiddenColumns } = tableOf(
      sheet,
      options.includeHidden,
      workbook,
      label,
    );
    selection.hiddenRowsLeftOut += hiddenRows;
    selection.hiddenColumnsLeftOut += hiddenColumns;
    if (!table) {
      if (first) throw new ToolError(s.firstSheetEmpty(label));
      selection.skippedEmpty.push(label);
      continue;
    }
    selection.tables.push(table);
    selection.merges += sheet.merges;
    if (sheet.formulasWithoutValue > 0) {
      selection.formulasWithoutValue.push({ name: label, count: sheet.formulasWithoutValue });
    }
    if (first) break;
  }
  if (selection.tables.length === 0) throw new ToolError(s.nothingToPrint(fileName));

  let rows = 0;
  let cells = 0;
  let characters = 0;
  for (const table of selection.tables) {
    rows += table.rows.length;
    cells += table.rows.length * table.columnNames.length;
    for (const row of table.rows) for (const cell of row.cells) characters += cell.length;
  }
  if (rows > MAX_ROWS) {
    throw new ToolError(s.tooManyRows(formatCount(rows), formatCount(MAX_ROWS)), {
      detail: s.tooManyRowsDetail,
    });
  }
  if (cells > MAX_CELLS) {
    throw new ToolError(s.tooManyCells(formatCount(cells), formatCount(MAX_CELLS)), {
      detail: s.tooManyRowsDetail,
    });
  }
  if (characters > MAX_CHARACTERS) {
    throw new ToolError(s.tooManyCharacters(formatCount(MAX_CHARACTERS)), {
      detail: s.tooManyRowsDetail,
    });
  }
  return selection;
}

// ---------------------------------------------------------------------------
// Converting

export type Converted = {
  bytes: Uint8Array;
  pages: number;
  report: LayoutReport;
  selection: Omit<Selection, 'tables'>;
  paper: string;
  /** What the file holds that is not drawn, for the report on the PDF. */
  extras: Extras;
};

export type ConvertContext = {
  loadFont: FontLoader;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

export async function convertBook(
  book: Book,
  fileName: string,
  options: Options,
  context: ConvertContext,
): Promise<Converted> {
  const { tables, ...selection } = selectTables(book, options, fileName);
  const upright = paperPoints(options.paper, 'portrait');
  const margin = mmToPoints(options.margin);
  const headerRows = Number(options.headerRows);
  let report: LayoutReport | null = null;
  const result = await composePages(
    (metrics, progress) => {
      const planned = planSheets(
        tables,
        {
          page: {
            ...upright,
            margins: { top: margin, right: margin, bottom: margin, left: margin },
          },
          orientation: options.orientation,
          fontSize: options.fontSize,
          headerRows,
          labelColumns: Number(options.labelColumns),
          fit: options.fit,
          grid: options.grid,
          zebra: options.zebra,
          pageNumbers: options.pageNumbers,
          sheetNames: tables.length > 1,
          maxPages: MAX_PAGES,
          signal: context.signal,
        },
        metrics,
        progress,
      );
      report = planned.report;
      return planned.document;
    },
    { ...upright, title: baseName(fileName) },
    {
      loadFont: context.loadFont,
      faces: headerRows > 0 ? ['sans', 'sans-bold'] : ['sans'],
      allowMissing: true,
      maxPages: MAX_PAGES,
      signal: context.signal,
      onProgress: context.onProgress,
    },
  );
  const final = report as LayoutReport | null;
  if (!final) throw new ToolError(s.nothingToPrint(fileName));
  return {
    bytes: result.bytes,
    pages: result.pages,
    report: { ...final, missing: result.missing },
    selection,
    paper: PAPER_SIZES.find((size) => size.id === options.paper)?.name ?? options.paper,
    extras: book.extras,
  };
}
