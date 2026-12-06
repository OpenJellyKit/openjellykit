/**
 * Spreadsheet workbook engine: Excel and OpenDocument workbooks to tables of text, and tables of
 * values to an Excel workbook.
 *
 * Used by the tools that view a workbook, export its sheets as CSV and build one from CSV. SheetJS
 * is loaded the first time a function runs, so importing this module costs a page nothing. Every
 * function here is synchronous once the library has loaded and can block for a large workbook:
 * call it from a worker.
 *
 * A workbook comes back as plain rows of strings. Formulas are not evaluated: a formula cell holds
 * the value the spreadsheet program last calculated and saved with the file.
 */
import type { CellObject, WorkBook, WorkSheet } from 'xlsx';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import { s } from './strings';

export type WorkbookFormat = 'xlsx' | 'ods' | 'xls';

/**
 * `shown`: each cell as the spreadsheet program displays it, with its number format applied
 * ("1,234.50", "3/14/2024", "12%").
 * `raw`: the stored value: numbers at full precision with no grouping, dates and times in
 * ISO 8601 ("2024-03-14", "2024-03-14T09:30:00", "09:30:00"), booleans as TRUE or FALSE.
 */
export type CellValues = 'shown' | 'raw';

export type ReadOptions = {
  values?: CellValues;
  /**
   * Most cells one sheet may span, counting the empty ones inside its used range. A sheet over
   * this is refused rather than laid out. Default 5,000,000.
   */
  maxCells?: number;
};

export type SheetTable = {
  name: string;
  /** Hidden in the spreadsheet program, either from the menu or "very hidden" by a macro. */
  hidden: boolean;
  /**
   * Every row from the first to the last that holds a value, each padded with empty strings to
   * `width`. The used range always starts at A1, so `rows[r][c]` is the cell at row r + 1 and
   * column `columnName(c)`.
   */
  rows: string[][];
  width: number;
  /** Cells that hold a formula. Their text is the last value the file saved for them. */
  formulas: number;
  /** Formula cells saved without a calculated value. They read as empty. */
  uncalculated: number;
  /** Merged ranges. Only the first cell of a merge holds the value. */
  merges: number;
};

export type Workbook = { format: WorkbookFormat; sheets: SheetTable[] };

export type WriteValue = string | number | boolean | null;
export type WriteSheet = { name: string; rows: readonly (readonly WriteValue[])[] };

export const DEFAULT_MAX_CELLS = 5_000_000;
export const EXCEL_MAX_ROWS = 1_048_576;
export const EXCEL_MAX_COLUMNS = 16_384;
export const EXCEL_MAX_CELL_TEXT = 32_767;
export const SHEET_NAME_MAX = 31;

const loadXlsx = lazyLib(() => import('xlsx'));
type Xlsx = Awaited<ReturnType<typeof loadXlsx>>;

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const OOXML_TYPES = code`[Content_Types].xml`;
const ODF_CONTENT = code`content.xml`;

function startsWith(bytes: Uint8Array, signature: readonly number[], at = 0): boolean {
  return signature.every((byte, index) => bytes[at + index] === byte);
}

/**
 * Which kind of workbook the bytes are, by their signature, or null when they are not one this
 * engine reads. An encrypted .xlsx is a compound file like an .xls and is reported as `xls`.
 */
export function detectWorkbookFormat(bytes: Uint8Array): WorkbookFormat | null {
  if (startsWith(bytes, CFB)) return 'xls';
  if (!startsWith(bytes, ZIP)) return null;
  // The central directory at the end of a zip names every entry. An Office Open XML package has
  // [Content_Types].xml; an OpenDocument one has content.xml and a mimetype entry.
  const tail = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, bytes.length - 65_536)));
  if (tail.includes(OOXML_TYPES)) return 'xlsx';
  if (tail.includes(ODF_CONTENT)) return 'ods';
  return 'xlsx';
}

/** Column letters for a 0-based index: 0 is A, 25 is Z, 26 is AA. */
export function columnName(index: number): string {
  let name = '';
  let rest = Math.floor(index) + 1;
  while (rest > 0) {
    const digit = (rest - 1) % 26;
    name = String.fromCharCode(65 + digit) + name;
    rest = Math.floor((rest - 1) / 26);
  }
  return name;
}

/** "B3" for a 0-based row and column. */
export function cellName(row: number, column: number): string {
  return `${columnName(column)}${row + 1}`;
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

type DateCode = { y: number; m: number; d: number; H: number; M: number; S: number };

/** A date serial to ISO 8601, keeping only the parts the value has. */
function isoFromSerial(xlsx: Xlsx, serial: number, date1904: boolean): string | null {
  const ssf = xlsx.SSF as {
    parse_date_code: (value: number, options?: { date1904?: boolean }) => DateCode | null;
  };
  const code = ssf.parse_date_code(serial, { date1904 });
  if (!code) return null;
  const date = `${pad(code.y, 4)}-${pad(code.m)}-${pad(code.d)}`;
  const time = `${pad(code.H)}:${pad(code.M)}:${pad(code.S)}`;
  const hasTime = code.H !== 0 || code.M !== 0 || code.S !== 0;
  if (Math.floor(serial) === 0 && !date1904) return time;
  return hasTime ? `${date}T${time}` : date;
}

function isoFromDate(date: Date): string {
  const day = `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  const time = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
  return time === '00:00:00' ? day : `${day}T${time}`;
}

function isDateFormat(xlsx: Xlsx, format: unknown): boolean {
  if (typeof format !== 'string' || format === 'General') return false;
  const ssf = xlsx.SSF as { is_date: (format: string) => boolean };
  return ssf.is_date(format);
}

function cellText(xlsx: Xlsx, cell: CellObject, values: CellValues, date1904: boolean): string {
  if (cell.v === undefined || cell.v === null) return '';
  if (cell.t === 'e') return cell.w ?? '#ERROR';
  if (values === 'shown') {
    if (typeof cell.w === 'string') return cell.w;
    try {
      return xlsx.utils.format_cell(cell);
    } catch {
      return String(cell.v);
    }
  }
  switch (cell.t) {
    case 'b':
      return cell.v ? 'TRUE' : 'FALSE';
    case 'n': {
      const number = Number(cell.v);
      if (isDateFormat(xlsx, cell.z))
        return isoFromSerial(xlsx, number, date1904) ?? String(number);
      return String(number);
    }
    case 'd':
      return cell.v instanceof Date ? isoFromDate(cell.v) : String(cell.v);
    default:
      return String(cell.v);
  }
}

function hasValue(cell: CellObject | null | undefined): cell is CellObject {
  return (
    Boolean(cell) && cell!.t !== 'z' && cell!.v !== undefined && cell!.v !== null && cell!.v !== ''
  );
}

function denseRows(sheet: WorkSheet): (CellObject[] | null | undefined)[] {
  const data = (sheet as { '!data'?: (CellObject[] | null | undefined)[] })['!data'];
  return data ?? [];
}

function readSheet(
  xlsx: Xlsx,
  name: string,
  sheet: WorkSheet,
  hidden: boolean,
  options: Required<ReadOptions>,
  date1904: boolean,
): SheetTable {
  const data = denseRows(sheet);
  // The used range is measured from the cells that hold something, never from the dimension the
  // file declares, which may be stale or made up.
  let height = 0;
  let width = 0;
  let formulas = 0;
  let uncalculated = 0;
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    if (!row) continue;
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell) continue;
      if (cell.f !== undefined) {
        formulas++;
        if (cell.v === undefined || cell.v === null) uncalculated++;
      }
      if (!hasValue(cell)) continue;
      if (r + 1 > height) height = r + 1;
      if (c + 1 > width) width = c + 1;
    }
  }
  if (height * width > options.maxCells) {
    throw new ToolError(s.sheetTooLarge(name, height * width, options.maxCells), {
      detail: s.sheetTooLargeDetail,
    });
  }
  const rows: string[][] = [];
  for (let r = 0; r < height; r++) {
    const source = data[r];
    const row = new Array<string>(width).fill('');
    if (source) {
      for (let c = 0; c < Math.min(width, source.length); c++) {
        const cell = source[c];
        if (cell) row[c] = cellText(xlsx, cell, options.values, date1904);
      }
    }
    rows.push(row);
  }
  return {
    name,
    hidden,
    rows,
    width,
    formulas,
    uncalculated,
    merges: sheet['!merges']?.length ?? 0,
  };
}

function translateFailure(error: unknown): ToolError {
  const message = error instanceof Error ? error.message : String(error);
  if (/password|encrypt/i.test(message)) {
    return new ToolError(s.encrypted, { detail: s.encryptedDetail, cause: error });
  }
  return new ToolError(s.unreadable, { cause: error });
}

/**
 * Reads every sheet of an .xlsx (or .xlsm), .xls or .ods workbook. Throws a ToolError for bytes that
 * are not a workbook, a password-protected or damaged one, and a sheet over `maxCells`.
 */
export async function readWorkbook(
  bytes: Uint8Array,
  options: ReadOptions = {},
): Promise<Workbook> {
  const settings: Required<ReadOptions> = {
    values: options.values ?? 'shown',
    maxCells: options.maxCells ?? DEFAULT_MAX_CELLS,
  };
  if (bytes.length === 0) throw new ToolError(s.emptyFile);
  const format = detectWorkbookFormat(bytes);
  if (!format) throw new ToolError(s.notASpreadsheet, { detail: s.notASpreadsheetDetail });
  const xlsx = await loadXlsx();
  let book: WorkBook;
  try {
    book = xlsx.read(bytes, {
      type: 'array',
      dense: true,
      cellNF: true,
      cellFormula: true,
      cellHTML: false,
      cellStyles: false,
      bookVBA: false,
    });
  } catch (error) {
    throw translateFailure(error);
  }
  if (book.SheetNames.length === 0) throw new ToolError(s.noSheets);
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
  const sheets = book.SheetNames.map((name, index) => {
    const sheet = book.Sheets[name];
    const hidden = (book.Workbook?.Sheets?.[index]?.Hidden ?? 0) !== 0;
    if (!sheet) {
      return { name, hidden, rows: [], width: 0, formulas: 0, uncalculated: 0, merges: 0 };
    }
    return readSheet(xlsx, name, sheet, hidden, settings, date1904);
  });
  return { format, sheets };
}

// Characters Excel does not allow in a sheet name.
const FORBIDDEN_IN_NAME = /[\\/?*[\]:]/g;

/**
 * A sheet name Excel accepts, made from any text: forbidden characters become spaces, leading
 * and trailing apostrophes go, it is cut to 31 characters without splitting a character, and a
 * name already in `taken` (compared without regard to case) gets " (2)", " (3)"… `taken` is
 * updated with the result.
 */
export function sheetName(raw: string, taken: Set<string>): string {
  let base = raw.replace(FORBIDDEN_IN_NAME, ' ').replace(/\s+/g, ' ').trim();
  base = base.replace(/^'+|'+$/g, '').trim();
  if (base === '' || base.toLowerCase() === 'history') base = s.defaultSheetName(taken.size + 1);
  const cut = (text: string, max: number) => {
    let out = '';
    for (const char of text) {
      if (out.length + char.length > max) break;
      out += char;
    }
    return out.trimEnd();
  };
  let name = cut(base, SHEET_NAME_MAX);
  for (let n = 2; taken.has(name.toLowerCase()); n++) {
    const suffix = ` (${n})`;
    name = cut(base, SHEET_NAME_MAX - suffix.length) + suffix;
  }
  taken.add(name.toLowerCase());
  return name;
}

/**
 * Builds an .xlsx workbook with one sheet per entry, in order. Strings are written as text and are
 * never read as formulas, numbers as numbers, booleans as booleans; null leaves a cell empty.
 * Sheet names are made safe with `sheetName`. Throws a ToolError for a sheet past Excel's row or
 * column limit or a cell past its text limit.
 */
export async function writeWorkbook(sheets: readonly WriteSheet[]): Promise<Uint8Array> {
  if (sheets.length === 0) throw new ToolError(s.noSheetsToWrite);
  const taken = new Set<string>();
  const named = sheets.map((sheet) => ({ ...sheet, safeName: sheetName(sheet.name, taken) }));
  for (const sheet of named) {
    if (sheet.rows.length > EXCEL_MAX_ROWS) {
      throw new ToolError(s.tooManyRows(sheet.safeName, sheet.rows.length));
    }
    for (let r = 0; r < sheet.rows.length; r++) {
      const row = sheet.rows[r] ?? [];
      if (row.length > EXCEL_MAX_COLUMNS) {
        throw new ToolError(s.tooManyColumns(sheet.safeName, row.length));
      }
      for (let c = 0; c < row.length; c++) {
        const value = row[c];
        if (typeof value === 'string' && value.length > EXCEL_MAX_CELL_TEXT) {
          throw new ToolError(s.cellTooLong(sheet.safeName, cellName(r, c)));
        }
      }
    }
  }
  const xlsx = await loadXlsx();
  const book = xlsx.utils.book_new();
  for (const sheet of named) {
    const worksheet = xlsx.utils.aoa_to_sheet(sheet.rows as WriteValue[][], { dense: true });
    xlsx.utils.book_append_sheet(book, worksheet, sheet.safeName);
  }
  const out = xlsx.write(book, {
    type: 'array',
    bookType: 'xlsx',
    compression: true,
  }) as ArrayBuffer;
  return new Uint8Array(out);
}
