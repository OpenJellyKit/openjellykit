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
export const MAX_ZIP_ENTRIES = 20_000;
export const MAX_ZIP_ENTRY_BYTES = 128 * 1024 * 1024;
export const MAX_ZIP_TOTAL_BYTES = 256 * 1024 * 1024;

const loadXlsx = lazyLib(() => import('xlsx'));
type Xlsx = Awaited<ReturnType<typeof loadXlsx>>;

const ZIP_LOCAL = [0x50, 0x4b, 0x03, 0x04];
const ZIP_EMPTY = [0x50, 0x4b, 0x05, 0x06];
const ZIP_SPANNED = [0x50, 0x4b, 0x07, 0x08];
const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const OOXML_TYPES = code`[Content_Types].xml`;
const ODF_CONTENT = code`content.xml`;

const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const MAX_ZIP_COMMENT = 0xffff;
const CFB_ENDOFCHAIN = 0xfffffffe;
const CFB_FREESECT = 0xffffffff;

function startsWith(bytes: Uint8Array, signature: readonly number[], at = 0): boolean {
  return signature.every((byte, index) => bytes[at + index] === byte);
}

function isZipContainer(bytes: Uint8Array): boolean {
  return (
    startsWith(bytes, ZIP_LOCAL) || startsWith(bytes, ZIP_EMPTY) || startsWith(bytes, ZIP_SPANNED)
  );
}

function readU64(view: DataView, at: number): number {
  const value = view.getBigUint64(at, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ToolError(s.unreadable);
  return Number(value);
}

/**
 * Parses a ZIP central directory before handing bytes to SheetJS, bounding entry count,
 * per-entry size and total unpacked size to stop zip bombs in .xlsx and .ods files.
 */
function validateZipContainer(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 22) throw new ToolError(s.unreadable);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.length - 22 - MAX_ZIP_COMMENT);
  let eocd = -1;
  let fallbackEocd = -1;
  for (let at = bytes.length - 22; at >= minOffset; at -= 1) {
    if (view.getUint32(at, true) === EOCD_SIG) {
      if (fallbackEocd < 0) fallbackEocd = at;
      if (at + 22 + view.getUint16(at + 20, true) === bytes.length) {
        eocd = at;
        break;
      }
    }
  }
  if (eocd < 0) eocd = fallbackEocd;
  if (eocd < 0) throw new ToolError(s.unreadable);

  let entriesOnDisk = view.getUint16(eocd + 8, true);
  let entryCount = view.getUint16(eocd + 10, true);
  let cdSize = view.getUint32(eocd + 12, true);
  let cdOffset = view.getUint32(eocd + 16, true);

  const needsZip64 =
    entriesOnDisk === 0xffff ||
    entryCount === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff;
  if (needsZip64) {
    if (eocd < 20 || view.getUint32(eocd - 20, true) !== ZIP64_LOCATOR_SIG) {
      throw new ToolError(s.unreadable);
    }
    const zip64At = readU64(view, eocd - 20 + 8);
    if (zip64At + 56 > bytes.length || view.getUint32(zip64At, true) !== ZIP64_EOCD_SIG) {
      throw new ToolError(s.unreadable);
    }
    entriesOnDisk = readU64(view, zip64At + 24);
    entryCount = readU64(view, zip64At + 32);
    cdSize = readU64(view, zip64At + 40);
    cdOffset = readU64(view, zip64At + 48);
  }

  if (entryCount > MAX_ZIP_ENTRIES || entriesOnDisk > MAX_ZIP_ENTRIES) {
    throw new ToolError(s.unreadable);
  }
  if (cdOffset > bytes.length || cdSize > bytes.length - cdOffset) {
    throw new ToolError(s.unreadable);
  }

  const cdEnd = cdOffset + cdSize;
  let at = cdOffset;
  let seen = 0;
  let total = 0;
  while (at < cdEnd) {
    seen += 1;
    if (seen > MAX_ZIP_ENTRIES) throw new ToolError(s.unreadable);
    if (at + 46 > cdEnd || view.getUint32(at, true) !== CENTRAL_SIG) {
      throw new ToolError(s.unreadable);
    }
    let compressed = view.getUint32(at + 20, true);
    let uncompressed = view.getUint32(at + 24, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    let localOffset = view.getUint32(at + 42, true);
    const nameEnd = at + 46 + nameLen;
    const extraEnd = nameEnd + extraLen;
    const next = extraEnd + commentLen;
    if (next > cdEnd) throw new ToolError(s.unreadable);

    let size = 0;
    const cdNeedsZip64 =
      compressed === 0xffffffff || uncompressed === 0xffffffff || localOffset === 0xffffffff;
    if (extraLen > 0) {
      let extra = nameEnd;
      while (extra + 4 <= extraEnd) {
        const id = view.getUint16(extra, true);
        const len = view.getUint16(extra + 2, true);
        if (id === 0x0001) {
          let p = extra + 4;
          const limit = Math.min(extraEnd, p + len);
          if (cdNeedsZip64) {
            if (uncompressed === 0xffffffff && p + 8 <= limit) {
              uncompressed = readU64(view, p);
              p += 8;
            }
            if (compressed === 0xffffffff && p + 8 <= limit) {
              compressed = readU64(view, p);
              p += 8;
            }
            if (localOffset === 0xffffffff && p + 8 <= limit) {
              localOffset = readU64(view, p);
            }
          } else {
            // SheetJS parses 0x0001 extra fields even when 32-bit fields are not 0xffffffff.
            if (p + 8 <= limit) {
              size = Math.max(size, readU64(view, p));
              p += 8;
            }
            if (p + 8 <= limit) {
              size = Math.max(size, readU64(view, p));
            }
          }
        }
        extra += 4 + len;
      }
      if (compressed === 0xffffffff || uncompressed === 0xffffffff) {
        throw new ToolError(s.unreadable);
      }
    } else if (compressed === 0xffffffff || uncompressed === 0xffffffff) {
      throw new ToolError(s.unreadable);
    }

    size = Math.max(size, uncompressed, compressed);
    if (localOffset + 30 <= bytes.length && view.getUint32(localOffset, true) === LOCAL_SIG) {
      let localCompressed = view.getUint32(localOffset + 18, true);
      let localUncompressed = view.getUint32(localOffset + 22, true);
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const localExtraStart = localOffset + 30 + localNameLen;
      const localExtraEnd = localExtraStart + localExtraLen;
      if (localExtraEnd > bytes.length) throw new ToolError(s.unreadable);
      let hasZip64Uncompressed = false;
      let hasZip64Compressed = false;
      let extra = localExtraStart;
      while (extra + 4 <= localExtraEnd) {
        const id = view.getUint16(extra, true);
        const len = view.getUint16(extra + 2, true);
        if (id === 0x0001) {
          const p = extra + 4;
          const limit = Math.min(localExtraEnd, p + len);
          if (p + 16 <= limit) {
            localUncompressed = readU64(view, p);
            localCompressed = readU64(view, p + 8);
            hasZip64Uncompressed = true;
            hasZip64Compressed = true;
          } else if (p + 8 <= limit) {
            const value = readU64(view, p);
            if (localUncompressed === 0xffffffff) {
              localUncompressed = value;
              hasZip64Uncompressed = true;
            } else if (localCompressed === 0xffffffff) {
              localCompressed = value;
              hasZip64Compressed = true;
            } else {
              size = Math.max(size, value);
            }
          }
        }
        extra += 4 + len;
      }
      if (
        (localCompressed === 0xffffffff && !hasZip64Compressed) ||
        (localUncompressed === 0xffffffff && !hasZip64Uncompressed)
      ) {
        throw new ToolError(s.unreadable);
      }
      size = Math.max(size, localCompressed, localUncompressed);
    }
    if (size > MAX_ZIP_ENTRY_BYTES) throw new ToolError(s.unreadable);
    total += size;
    if (total > MAX_ZIP_TOTAL_BYTES) throw new ToolError(s.unreadable);
    at = next;
  }
  if (entryCount > 0 && seen === 0) throw new ToolError(s.unreadable);

  // SheetJS scans backwards for the last raw PK\x05\x06 without checking comment length; strip
  // any trailing comment containing PK\x05\x06 so SheetJS reads the exact EOCD validated above.
  if (eocd + 22 < bytes.length) {
    for (let i = eocd + 1; i <= bytes.length - 4; i += 1) {
      if (view.getUint32(i, true) === EOCD_SIG) {
        const trimmed = bytes.slice(0, eocd + 22);
        new DataView(trimmed.buffer, trimmed.byteOffset, trimmed.byteLength).setUint16(
          eocd + 20,
          0,
          true,
        );
        return trimmed;
      }
    }
  }
  return bytes;
}

/**
 * Validates the fixed fields and sector counts of a Compound File Binary header
 * before handing bytes to SheetJS (matching `email-message/msg.ts`).
 */
function validateCfbContainer(bytes: Uint8Array): void {
  if (bytes.length < 512) throw new ToolError(s.unreadable);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sectorShift = view.getUint16(30, true);
  const sectorSize = sectorShift === 9 ? 512 : sectorShift === 12 ? 4096 : 0;
  if (
    view.getUint16(28, true) !== 0xfffe ||
    sectorSize === 0 ||
    view.getUint16(32, true) !== 6 ||
    bytes.length < 2 * sectorSize
  ) {
    throw new ToolError(s.unreadable);
  }
  const sectors = Math.ceil(bytes.length / sectorSize) - 1;
  const dirSectors = view.getUint32(40, true);
  const fatSectors = view.getUint32(44, true);
  const firstDirSector = view.getUint32(48, true);
  const firstMiniFatSector = view.getUint32(60, true);
  const miniFatSectors = view.getUint32(64, true);
  const firstDifatSector = view.getUint32(68, true);
  const difatSectors = view.getUint32(72, true);
  if (
    dirSectors > sectors ||
    fatSectors === 0 ||
    fatSectors > sectors ||
    miniFatSectors > sectors ||
    difatSectors > sectors ||
    firstDirSector >= sectors ||
    (firstMiniFatSector !== CFB_ENDOFCHAIN &&
      firstMiniFatSector !== CFB_FREESECT &&
      firstMiniFatSector >= sectors) ||
    (firstDifatSector !== CFB_ENDOFCHAIN &&
      firstDifatSector !== CFB_FREESECT &&
      firstDifatSector >= sectors)
  ) {
    throw new ToolError(s.unreadable);
  }
}

/**
 * Which kind of workbook the bytes are, by their signature, or null when they are not one this
 * engine reads. An encrypted .xlsx is a compound file like an .xls and is reported as `xls`.
 */
export function detectWorkbookFormat(bytes: Uint8Array): WorkbookFormat | null {
  if (startsWith(bytes, CFB)) return 'xls';
  if (!isZipContainer(bytes)) return null;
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
  let input = bytes;
  if (startsWith(bytes, CFB)) validateCfbContainer(bytes);
  else if (isZipContainer(bytes)) input = validateZipContainer(bytes);
  const xlsx = await loadXlsx();
  let book: WorkBook;
  try {
    book = xlsx.read(input, {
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
