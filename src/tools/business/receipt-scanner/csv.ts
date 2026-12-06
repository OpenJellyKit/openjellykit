/**
 * The two CSV downloads. In a module of their own so that the CSV writer they
 * are built on loads when a download is asked for, not with the page.
 */
import { looksLikeFormula } from '@/engines/csv';
import { writeTable } from '@/engines/csv-table';
import { FIELD_KEYS, FIELD_LABELS, type FieldKey } from './logic';
import { s } from './strings';

/*
 * Each row carries its receipt's number as shown on the page as well as the photo's name:
 * a phone names every photo taken from the page "image.jpg", so the name alone does not
 * tie a line item to its receipt.
 */
export type ReceiptRow = {
  receipt: number;
  file: string;
  values: Readonly<Record<FieldKey, string>>;
};
export type ItemRow = {
  receipt: number;
  file: string;
  description: string;
  quantity: string;
  amount: string;
};

/** Text a spreadsheet would run as a formula is kept as text, as the site's other CSV writers do. */
export function csvCell(text: string): string {
  const flat = text.replace(/[\r\n]+/g, ' ');
  return looksLikeFormula(flat) ? `'${flat}` : flat;
}

function csv(rows: readonly (readonly string[])[]): string {
  return `${writeTable(
    rows.map((row) => row.map(csvCell)),
    { delimiter: 'comma' },
  )}\n`;
}

/** One row per receipt. */
export function receiptsCsv(rows: readonly ReceiptRow[]): string {
  return csv([
    [s.columnReceipt, s.columnFile, ...FIELD_KEYS.map((key) => FIELD_LABELS[key])],
    ...rows.map((row) => [
      String(row.receipt),
      row.file,
      ...FIELD_KEYS.map((key) => row.values[key]),
    ]),
  ]);
}

/** One row per line item, with the file it came from. */
export function itemsCsv(rows: readonly ItemRow[]): string {
  return csv([
    [s.columnReceipt, s.columnFile, s.columnDescription, s.columnQuantity, s.columnAmount],
    ...rows.map((row) => [
      String(row.receipt),
      row.file,
      row.description,
      row.quantity,
      row.amount,
    ]),
  ]);
}
