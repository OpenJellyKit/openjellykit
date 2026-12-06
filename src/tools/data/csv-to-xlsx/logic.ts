import { parseTable } from '@/engines/csv-table';
import { writeWorkbook, type WriteValue } from '@/engines/spreadsheet-workbook';
import { baseName, uniqueNames } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

export const COMBINED_NAME = code`combined.xlsx`;

export type CsvInput = { name: string; bytes: Uint8Array };
export type WorkbookFile = { name: string; bytes: Uint8Array };

/**
 * Reads the bytes of a CSV file as text: UTF-16 when it starts with a UTF-16 byte order mark,
 * otherwise UTF-8, and Windows-1252 (what Excel on Windows writes) when it is not valid UTF-8.
 */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// A plain decimal written the way a number is written: no plus sign, no leading zeros, no
// grouping, no currency. Anything else is more likely a code than a quantity.
const PLAIN_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d{1,3})?$/;

/** The cell a CSV value becomes: a number when it is one and survives as one, otherwise text. */
export function cellValue(text: string, types: Options['types']): WriteValue {
  if (text === '') return null;
  if (types === 'text' || !PLAIN_NUMBER.test(text) || text === '-0') return text;
  // Excel keeps 15 significant digits; a longer value would lose its last ones.
  const mantissa = text
    .replace(/[eE].*$/, '')
    .replace(/[-.]/g, '')
    .replace(/^0+/, '');
  if (mantissa.length > 15) return text;
  const value = Number(text);
  // 1e-400 is not zero, but it would be stored as zero.
  if (value === 0 && mantissa !== '') return text;
  return Number.isFinite(value) ? value : text;
}

/** The rows of one CSV as cells for a sheet. */
export function csvRows(
  text: string,
  options: Pick<Options, 'delimiter' | 'types'>,
): WriteValue[][] {
  const table = parseTable(text, options.delimiter);
  return table.rows.map((row) => row.cells.map((cell) => cellValue(cell, options.types)));
}

/** One workbook holding a sheet per file, or a workbook per file. */
export async function csvToWorkbooks(
  inputs: readonly CsvInput[],
  options: Options,
): Promise<WorkbookFile[]> {
  const sheets = inputs.map((input) => ({
    name: baseName(input.name),
    rows: csvRows(decodeCsv(input.bytes), options),
  }));
  if (options.layout === 'separate' || sheets.length === 1) {
    const names = uniqueNames(sheets.map((sheet) => `${sheet.name}.xlsx`));
    const out: WorkbookFile[] = [];
    for (const [index, sheet] of sheets.entries()) {
      out.push({ name: names[index] ?? `${sheet.name}.xlsx`, bytes: await writeWorkbook([sheet]) });
    }
    return out;
  }
  return [{ name: COMBINED_NAME, bytes: await writeWorkbook(sheets) }];
}
