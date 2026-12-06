/**
 * Reading: a workbook (XLSX, XLS, ODS) or a delimited text file (CSV, TSV) into sheets of cell
 * text, exactly as the file formats it, with what the file holds that the PDF will not show.
 * Pure apart from the lazily loaded libraries; runs in the tool's worker.
 */
import { detectDelimiter, parseTable, type DelimiterName } from '@/engines/csv-table';
import { ToolError } from '@/lib/errors';
import { extensionOf } from '@/lib/files';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Most rows printed at once, over every sheet chosen. */
export const MAX_ROWS = 50_000;
/** Most columns in one sheet. */
export const MAX_COLUMNS = 200;
/** Most cells printed at once (rows × columns, over every sheet chosen). */
export const MAX_CELLS = 1_000_000;
/** Most characters printed at once. */
export const MAX_CHARACTERS = 3_000_000;
/** Most pages in one PDF. */
export const MAX_PAGES = 2_000;
/** Most a workbook may unpack to. A real one with 50,000 rows is far below it. */
export const MAX_UNPACKED_BYTES = 200 * 1024 * 1024;

export type SourceKind = 'xlsx' | 'xls' | 'ods' | 'csv' | 'tsv';
export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

export type RawRow = {
  /** Cell text by column index; missing or '' for an empty cell. */
  cells: string[];
  /** Columns whose value is a number or a date, printed aligned right. */
  numeric?: Set<number>;
};

export type RawSheet = {
  /** The sheet's name; '' for a CSV or TSV file, which has none. */
  name: string;
  hidden: boolean;
  /** Rows by row index (0-based), with holes for empty rows. */
  rows: (RawRow | undefined)[];
  /** One more than the highest column index holding text. */
  columns: number;
  hiddenRows: ReadonlySet<number>;
  hiddenColumns: ReadonlySet<number>;
  merges: number;
  /** Formula cells saved without a result, which print empty. */
  formulasWithoutValue: number;
  /** More rows than MAX_ROWS; only the first ones were read. */
  truncated: boolean;
};

/** What the file holds that is not drawn. Counts are of parts in the file. */
export type Extras = { charts: number; pictures: number; comments: number; shapes: boolean };

export type Book = {
  kind: SourceKind;
  sheets: RawSheet[];
  extras: Extras;
  /** Delimited text only. */
  encoding?: Encoding;
  delimiter?: DelimiterName;
};

const NO_EXTRAS: Extras = { charts: 0, pictures: 0, comments: 0, shapes: false };
const WORKBOOK_EXTENSIONS = new Set(['xlsx', 'xlsm', 'xls', 'ods']);

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWith(bytes: Uint8Array, magic: readonly number[]): boolean {
  return magic.every((byte, index) => bytes[index] === byte);
}

/** Reads any file the tool takes. Throws ToolError, naming the file, for anything it cannot. */
export async function readBook(
  bytes: Uint8Array,
  name: string,
  delimiter: Options['delimiter'] = 'auto',
): Promise<Book> {
  if (bytes.length === 0) throw new ToolError(s.emptyFile(name));
  if (startsWith(bytes, ZIP)) return readZipBook(bytes, name);
  if (startsWith(bytes, CFB)) {
    if (holdsEncryptionInfo(bytes)) throw new ToolError(s.passwordProtected(name));
    return readWithSheetJs(bytes, name, 'xls', NO_EXTRAS);
  }
  const extension = extensionOf(name);
  if (WORKBOOK_EXTENSIONS.has(extension)) {
    // Some programs save a web page or an XML spreadsheet with an .xls name; the reader takes those.
    if (extension === 'xls' && looksLikeMarkup(bytes)) {
      return readWithSheetJs(bytes, name, 'xls', NO_EXTRAS);
    }
    // Many programs export tab- or comma-separated text with an .xls name, which the
    // spreadsheet program opens as a table.
    if (extension === 'xls') {
      let text: string;
      try {
        text = decodeText(bytes, name).text;
      } catch {
        throw new ToolError(s.notAWorkbook(name));
      }
      // Markup the reader did not take (UTF-16) and web archives are not tables of text.
      const start = text.replace(/^﻿/, '').trimStart();
      // Only a tag or a header block counts: a table may begin with "<5 mm" or "MIME-Version:".
      const markup = /^<[A-Za-z!?]/.test(start);
      const archive = /^MIME-Version:[ \t]*\d[^\n]*\r?\n[\w-]+:/i.test(start);
      if (markup || archive) {
        throw new ToolError(s.notAWorkbook(name));
      }
      return readDelimited(bytes, name, delimiter);
    }
    throw new ToolError(s.notAWorkbook(name));
  }
  return readDelimited(bytes, name, delimiter);
}

// ---------------------------------------------------------------------------
// Delimited text

/** Text from bytes: a byte order mark decides, then UTF-8 if the bytes are valid, else Windows-1252. */
export function decodeText(bytes: Uint8Array, name: string): { text: string; encoding: Encoding } {
  let encoding: Encoding | null = null;
  let start = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    encoding = 'utf-8';
    start = 3;
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = 'utf-16le';
    start = 2;
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = 'utf-16be';
    start = 2;
  } else {
    encoding = utf16WithoutMark(bytes);
  }
  const body = bytes.subarray(start);
  if (encoding === null && body.includes(0)) throw new ToolError(s.notText(name));
  let text: string;
  if (encoding !== null) {
    text = new TextDecoder(encoding).decode(body);
  } else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(body);
      encoding = 'utf-8';
    } catch {
      text = new TextDecoder('windows-1252').decode(body);
      encoding = 'windows-1252';
    }
  }
  if (looksBinary(text)) throw new ToolError(s.notText(name));
  return { text, encoding };
}

/** UTF-16 text saved without a byte order mark has a zero in every other byte. */
function utf16WithoutMark(bytes: Uint8Array): Encoding | null {
  const sample = bytes.subarray(0, 4096);
  if (sample.length < 4) return null;
  let evenZeros = 0;
  let oddZeros = 0;
  for (let index = 0; index < sample.length; index += 1) {
    if (sample[index] !== 0) continue;
    if (index % 2 === 0) evenZeros += 1;
    else oddZeros += 1;
  }
  const half = sample.length / 2;
  if (oddZeros > half * 0.6 && evenZeros < half * 0.05) return 'utf-16le';
  if (evenZeros > half * 0.6 && oddZeros < half * 0.05) return 'utf-16be';
  return null;
}

/** More than 1% control characters (tab, line breaks and form feed aside) is not a text table. */
function looksBinary(text: string): boolean {
  const sample = text.slice(0, 64 * 1024);
  let controls = 0;
  for (let index = 0; index < sample.length; index += 1) {
    const unit = sample.charCodeAt(index);
    if ((unit < 0x20 && unit !== 9 && unit !== 10 && unit !== 12 && unit !== 13) || unit === 0x7f) {
      controls += 1;
    }
  }
  return controls > sample.length * 0.01;
}

function looksLikeMarkup(bytes: Uint8Array): boolean {
  if (bytes.subarray(0, 4096).includes(0)) return false;
  const head = new TextDecoder('utf-8').decode(bytes.subarray(0, 1024)).trimStart();
  return head.startsWith('<');
}

/** A cell of a text table that reads as a number, an amount or a percentage. */
const NUMBER = /^[-+(]?[$€£¥]?\s?\d[\d,.  ' ]*(?:[eE][-+]?\d+)?\s?%?\)?$/;

export function readDelimited(
  bytes: Uint8Array,
  name: string,
  delimiter: Options['delimiter'],
): Book {
  const { text, encoding } = decodeText(bytes, name);
  if (text.trim() === '') throw new ToolError(s.emptyFile(name));
  const kind: SourceKind = ['tsv', 'tab'].includes(extensionOf(name)) ? 'tsv' : 'csv';
  const chosen: DelimiterName =
    delimiter !== 'auto' ? delimiter : kind === 'tsv' ? 'tab' : detectDelimiter(text);
  const table = parseTable(text, chosen);
  const rows: RawRow[] = [];
  let columns = 0;
  for (const parsed of table.rows) {
    const row: RawRow = { cells: parsed.cells };
    parsed.cells.forEach((cell, column) => {
      if (NUMBER.test(cell.trim())) (row.numeric ??= new Set()).add(column);
    });
    // Trailing empty fields (a line ending in delimiters) are not columns.
    let width = parsed.cells.length;
    while (width > 0 && (parsed.cells[width - 1] ?? '') === '') width -= 1;
    columns = Math.max(columns, width);
    rows.push(row);
  }
  const sheet: RawSheet = {
    name: '',
    hidden: false,
    rows,
    columns,
    hiddenRows: new Set(),
    hiddenColumns: new Set(),
    merges: 0,
    formulasWithoutValue: 0,
    truncated: rows.length > MAX_ROWS,
  };
  return { kind, sheets: [sheet], extras: NO_EXTRAS, encoding, delimiter: table.delimiter };
}

// ---------------------------------------------------------------------------
// Workbooks

/** An encrypted Office file is a compound file holding a stream named EncryptionInfo. */
function holdsEncryptionInfo(bytes: Uint8Array): boolean {
  const needle = [...code`EncryptionInfo`].flatMap((character) => [character.charCodeAt(0), 0]);
  const first = needle[0] as number;
  const end = bytes.length - needle.length;
  for (let index = bytes.indexOf(first); index >= 0 && index <= end;) {
    if (needle.every((byte, offset) => bytes[index + offset] === byte)) return true;
    index = bytes.indexOf(first, index + 1);
  }
  return false;
}

type ZipEntry = { name: string; size: number };

async function listZip(bytes: Uint8Array, name: string): Promise<ZipEntry[]> {
  const { unzipSync } = await import('fflate');
  const entries: ZipEntry[] = [];
  try {
    unzipSync(bytes, {
      filter: (file) => {
        entries.push({ name: file.name, size: file.originalSize });
        return false;
      },
    });
  } catch (cause) {
    throw new ToolError(s.unreadable(name), { cause });
  }
  return entries;
}

/**
 * The sizes a zip declares can be false, and the workbook reader grows its buffers past them.
 * So every part is inflated once here, in small steps, counting what comes out and keeping
 * none of it, and the file is refused as soon as the total passes the limit.
 */
async function checkUnpacked(bytes: Uint8Array, name: string): Promise<void> {
  const { Unzip, UnzipInflate } = await import('fflate');
  let total = 0;
  let failed: unknown = null;
  const unzip = new Unzip((file) => {
    file.ondata = (error, chunk) => {
      if (error) failed ??= error;
      total += chunk?.length ?? 0;
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  // Small steps bound what one step can inflate to (deflate expands at most about 1,000 times).
  const step = 16 * 1024;
  try {
    for (let at = 0; at < bytes.length && total <= MAX_UNPACKED_BYTES && !failed; at += step) {
      unzip.push(bytes.subarray(at, at + step), at + step >= bytes.length);
    }
  } catch (cause) {
    failed ??= cause;
  }
  if (total > MAX_UNPACKED_BYTES) {
    throw new ToolError(s.unpacksTooLarge(name, MAX_UNPACKED_BYTES / 1024 / 1024));
  }
  if (failed) throw new ToolError(s.unreadable(name), { cause: failed });
}

async function readZipBook(bytes: Uint8Array, name: string): Promise<Book> {
  const entries = await listZip(bytes, name);
  const unpacked = entries.reduce((total, entry) => total + entry.size, 0);
  if (unpacked > MAX_UNPACKED_BYTES) {
    throw new ToolError(s.unpacksTooLarge(name, MAX_UNPACKED_BYTES / 1024 / 1024));
  }
  await checkUnpacked(bytes, name);
  const names = entries.map((entry) => entry.name);
  const has = (pattern: RegExp) => names.filter((part) => pattern.test(part)).length;
  if (has(/^xl\/workbook\.(xml|bin)$/i) > 0) {
    return readWithSheetJs(bytes, name, 'xlsx', {
      charts: has(/^xl\/charts\/chart[^/]*\.xml$/i),
      pictures: has(/^xl\/media\//i),
      comments: has(/^xl\/(comments[^/]*|threadedComments\/[^/]+)\.xml$/i),
      shapes: has(/^xl\/drawings\/drawing[^/]*\.xml$/i) > 0,
    });
  }
  if (names.includes('content.xml')) {
    const content = await unzipOne(bytes, 'content.xml', name);
    checkOdsCells(content, name);
    return readWithSheetJs(bytes, name, 'ods', {
      charts: has(/^Object [^/]+\/content\.xml$/),
      pictures: has(/^Pictures\/./),
      comments: (content.match(/<office:annotation\b/g) ?? []).length,
      shapes: /<draw:(?:custom-shape|rect|ellipse|line|polygon|polyline|path|connector)\b/.test(
        content,
      ),
    });
  }
  throw new ToolError(s.notAWorkbook(name));
}

async function unzipOne(bytes: Uint8Array, part: string, name: string): Promise<string> {
  const { unzipSync } = await import('fflate');
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (file) => file.name === part });
  } catch (cause) {
    throw new ToolError(s.unreadable(name), { cause });
  }
  return new TextDecoder('utf-8').decode(files[part] ?? new Uint8Array());
}

const ROW_TAG = /<table:table-row\b([^>]*?)(\/?)>|<\/table:table-row>/g;
const CELL_TAG = /<table:(?:covered-)?table-cell\b([^>]*?)(\/?)>/g;

function repeatOf(attributes: string, which: 'rows' | 'columns'): number {
  const match = new RegExp(`table:number-${which}-repeated="(\\d+)"`).exec(attributes);
  return match ? Number(match[1]) : 1;
}

/**
 * An OpenDocument sheet can say "this cell, a million times" in a few bytes. Empty repeats are
 * how real files pad a sheet; repeated cells that hold a value would each become a cell in
 * memory, so their total is checked before the file is read.
 */
export function checkOdsCells(content: string, name: string): void {
  let total = 0;
  let rowRepeat = 1;
  let rowStart = -1;
  ROW_TAG.lastIndex = 0;
  for (let match = ROW_TAG.exec(content); match; match = ROW_TAG.exec(content)) {
    if (match[0].startsWith('</')) {
      if (rowStart >= 0) {
        total += rowRepeat * valuedCells(content.slice(rowStart, match.index));
        if (total > MAX_CELLS * 2) throw new ToolError(s.declaresTooManyCells(name));
      }
      rowStart = -1;
      continue;
    }
    if (match[2] === '/') continue;
    rowRepeat = repeatOf(match[1] ?? '', 'rows');
    rowStart = ROW_TAG.lastIndex;
  }
}

function valuedCells(row: string): number {
  let count = 0;
  CELL_TAG.lastIndex = 0;
  for (let match = CELL_TAG.exec(row); match; match = CELL_TAG.exec(row)) {
    const attributes = match[1] ?? '';
    const empty = match[2] === '/' && !/office:value-type=/.test(attributes);
    if (!empty) count += repeatOf(attributes, 'columns');
  }
  return count;
}

type SheetJsCell = { t?: string; v?: unknown; w?: string; f?: string; z?: unknown };
type SheetJsSheet = {
  '!data'?: (SheetJsCell[] | undefined)[];
  '!rows'?: ({ hidden?: boolean } | undefined)[];
  '!cols'?: ({ hidden?: boolean } | undefined)[];
  '!merges'?: unknown[];
};

/**
 * The text a cell shows: the library's formatted text, else its value. `isDate` tells a date
 * or time format (the cell's format is kept because the workbook is read with cell styles).
 */
export function cellText(
  cell: SheetJsCell | undefined,
  isDate: (format: string) => boolean = () => false,
): string {
  if (!cell || cell.t === 'z') return '';
  if (typeof cell.w === 'string') {
    const shown = cell.t === 'n' ? cell.w.trim() : cell.w;
    // The library formats a negative serial under a date format as nothing: the value is
    // printed rather than the cell lost. Other empty text is a format hiding the value (;;;).
    const lostDate = typeof cell.v === 'number' && typeof cell.z === 'string' && isDate(cell.z);
    if (shown !== '' || !lostDate) return shown;
  }
  const value = cell.v;
  if (value === undefined || value === null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

async function readWithSheetJs(
  bytes: Uint8Array,
  name: string,
  kind: 'xlsx' | 'xls' | 'ods',
  extras: Extras,
): Promise<Book> {
  const XLSX = await import('xlsx');
  const isDate = (format: string) => XLSX.SSF.is_date(format);
  let workbook: ReturnType<typeof XLSX.read>;
  try {
    workbook = XLSX.read(bytes, {
      type: 'array',
      dense: true,
      cellStyles: true,
      cellFormula: true,
      cellHTML: false,
      cellNF: false,
      bookVBA: false,
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '';
    if (/password|encrypt/i.test(message))
      throw new ToolError(s.passwordProtected(name), { cause });
    throw new ToolError(s.unreadable(name), { cause });
  }
  const states = workbook.Workbook?.Sheets ?? [];
  const sheets = workbook.SheetNames.map((sheetName, index): RawSheet => {
    const sheet = (workbook.Sheets[sheetName] ?? {}) as SheetJsSheet;
    const data = sheet['!data'] ?? [];
    const rows: (RawRow | undefined)[] = [];
    let columns = 0;
    let formulasWithoutValue = 0;
    // Every row is read, so that a filled cell after a gap past the limit is never dropped
    // unnoticed; rows past it are only looked at, not kept.
    let truncated = false;
    data.forEach((cells, rowIndex) => {
      if (!cells) return;
      if (rowIndex >= MAX_ROWS && !truncated) {
        truncated = cells.some((cell) => cellText(cell, isDate) !== '');
      }
      if (rowIndex > MAX_ROWS) return;
      let row: RawRow | undefined;
      cells.forEach((cell, column) => {
        if (cell?.f !== undefined && (cell.t === 'z' || cell.v === undefined)) {
          formulasWithoutValue += 1;
        }
        const text = cellText(cell, isDate);
        if (text === '') return;
        row ??= { cells: [] };
        row.cells[column] = text;
        if (cell?.t === 'n' || cell?.t === 'd') (row.numeric ??= new Set()).add(column);
        columns = Math.max(columns, column + 1);
      });
      rows[rowIndex] = row;
    });
    const hiddenRows = new Set<number>();
    sheet['!rows']?.forEach((info, rowIndex) => {
      if (info?.hidden) hiddenRows.add(rowIndex);
    });
    const hiddenColumns = new Set<number>();
    sheet['!cols']?.forEach((info, column) => {
      if (info?.hidden) hiddenColumns.add(column);
    });
    return {
      name: sheetName,
      hidden: Boolean(states[index]?.Hidden),
      rows,
      columns,
      hiddenRows,
      hiddenColumns,
      merges: sheet['!merges']?.length ?? 0,
      formulasWithoutValue,
      truncated,
    };
  });
  if (sheets.length === 0) throw new ToolError(s.unreadable(name));
  return { kind, sheets, extras };
}

/** "A", "B", … "Z", "AA": a column's name in a spreadsheet. */
export function columnLetters(index: number): string {
  let name = '';
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  }
  return name;
}

export const formatCount = (value: number): string => formatNumber(value, 0);
