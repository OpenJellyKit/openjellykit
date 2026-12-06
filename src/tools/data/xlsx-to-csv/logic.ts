import { writeTable } from '@/engines/csv-table';
import { readWorkbook, type SheetTable } from '@/engines/spreadsheet-workbook';
import { ToolError } from '@/lib/errors';
import { baseName, uniqueNames } from '@/lib/files';
import type { Options } from './options';
import { s } from './strings';

export type CsvFile = { name: string; bytes: Uint8Array };

type Selection = Pick<Options, 'sheets' | 'sheet' | 'includeHidden'>;

/** The sheets to export, in workbook order. Throws when the choice matches none. */
export function selectSheets(sheets: readonly SheetTable[], options: Selection): SheetTable[] {
  if (options.sheets === 'first') return sheets.slice(0, 1);
  if (options.sheets === 'all') {
    if (options.includeHidden) return [...sheets];
    const visible = sheets.filter((sheet) => !sheet.hidden);
    if (visible.length === 0) throw new ToolError(s.allHidden, { detail: s.allHiddenDetail });
    return visible;
  }
  const wanted = options.sheet.trim();
  if (!wanted) throw new ToolError(s.noSheetGiven);
  const list = s.sheetList(sheets.map((sheet) => `“${sheet.name}”`).join(', '));
  const exact = sheets.find((sheet) => sheet.name === options.sheet || sheet.name === wanted);
  if (exact) return [exact];
  const loose = sheets.find((sheet) => sheet.name.trim().toLowerCase() === wanted.toLowerCase());
  if (loose) return [loose];
  if (/^\d+$/.test(wanted)) {
    const number = Number(wanted);
    const byNumber = sheets[number - 1];
    if (number >= 1 && byNumber) return [byNumber];
    throw new ToolError(s.noSheetNumbered(number, sheets.length), { detail: list });
  }
  throw new ToolError(s.noSheetNamed(wanted), { detail: list });
}

/** Text in the chosen encoding. UTF-16 LE always starts with its byte order mark. */
export function encodeText(text: string, encoding: Options['encoding']): Uint8Array {
  if (encoding === 'utf16le') {
    const out = new Uint8Array(2 + text.length * 2);
    out[0] = 0xff;
    out[1] = 0xfe;
    for (let index = 0; index < text.length; index++) {
      const unit = text.charCodeAt(index);
      out[2 + index * 2] = unit & 0xff;
      out[3 + index * 2] = unit >> 8;
    }
    return out;
  }
  const body = new TextEncoder().encode(text);
  if (encoding === 'utf8') return body;
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf]);
  out.set(body, 3);
  return out;
}

// Characters that file systems refuse in a name. Sheet names cannot hold \ / ? * : [ ] already.
const UNSAFE_IN_FILE_NAME = /["<>|\u0000-\u001f]/g;

/** The CSV file name for one sheet of a workbook. */
export function csvName(fileName: string, sheet: string, onlySheet: boolean): string {
  const base = baseName(fileName);
  if (onlySheet) return `${base}.csv`;
  return `${base} - ${sheet.replace(UNSAFE_IN_FILE_NAME, '_')}.csv`;
}

/** One sheet as CSV text. */
export function sheetToCsv(sheet: SheetTable, options: Pick<Options, 'delimiter' | 'lineEnding'>) {
  const text = writeTable(sheet.rows, {
    delimiter: options.delimiter,
    newline: options.lineEnding === 'crlf' ? '\r\n' : '\n',
  });
  // A file that ends with a line break is what most programs write and expect.
  return text === '' ? '' : `${text}${options.lineEnding === 'crlf' ? '\r\n' : '\n'}`;
}

/** Every chosen sheet of a workbook as a CSV file. */
export async function workbookToCsv(
  bytes: Uint8Array,
  fileName: string,
  options: Options,
): Promise<CsvFile[]> {
  const book = await readWorkbook(bytes, { values: options.values });
  const chosen = selectSheets(book.sheets, options);
  const onlySheet = book.sheets.length === 1;
  const names = uniqueNames(chosen.map((sheet) => csvName(fileName, sheet.name, onlySheet)));
  return chosen.map((sheet, index) => ({
    name: names[index] ?? csvName(fileName, sheet.name, onlySheet),
    bytes: encodeText(sheetToCsv(sheet, options), options.encoding),
  }));
}
