/**
 * Ledger-document engine: the shared core of business documents that are a
 * table of money lines with totals (expense reports, invoices built from
 * timesheets, and the document tools to come).
 *
 * - Money is exact: whole numbers of the smallest unit as BigInt, rounded
 *   only where a rate or a percentage makes it necessary, halves away from zero.
 * - CSV export is spreadsheet-safe.
 * - PDF export lays out heading, parties, facts, a multi-page table, totals,
 *   notes and appended receipts with pdf-lib (loaded on first use).
 *
 * See README.md for the API.
 */
export {
  LEDGER_CURRENCIES,
  amountForMinutes,
  divideRounded,
  formatMoney,
  parseMoney,
  parsePercent,
  percentOf,
  sumMoney,
  type LedgerCurrency,
} from './money';
export { toCsv } from './csv';
export { addDays, localDate, parseDate, type DateOrder } from './dates';
export {
  assertWritable,
  buildLedgerPdf,
  documentTexts,
  pdfText,
  unwritableCharacters,
  wrapText,
  type LedgerAttachment,
  type LedgerColumn,
  type LedgerDocument,
} from './pdf';
