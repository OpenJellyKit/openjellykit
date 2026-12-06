import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('business/receipt-scanner', {
  // Options
  dateOrder: 'Dates like 04/03/2026',
  dateOrderAuto: 'Work it out',
  dateOrderDayFirst: 'Day first',
  dateOrderMonthFirst: 'Month first',
  dateOrderHelp:
    'When both numbers could be the month. “Work it out” follows another date on the receipt that can be read only one way, then the currency (euro, pound and others: day first), then month first.',

  // Fields and columns
  merchant: 'Merchant',
  date: 'Date',
  currency: 'Currency',
  subtotal: 'Subtotal',
  tax: 'Tax',
  tip: 'Tip',
  total: 'Total',
  payment: 'Payment method',
  columnReceipt: 'Receipt',
  columnFile: 'File',
  columnDescription: 'Description',
  columnQuantity: 'Quantity',
  columnAmount: 'Amount',

  // Payment methods, as written in the table
  methodVisa: 'Visa',
  methodMastercard: 'Mastercard',
  methodAmex: 'American Express',
  methodDiscover: 'Discover',
  methodMaestro: 'Maestro',
  methodApplePay: 'Apple Pay',
  methodGooglePay: 'Google Pay',
  methodGiftCard: 'Gift card',
  methodDebit: 'Debit card',
  methodCredit: 'Credit card',
  methodContactless: 'Contactless card',
  methodCash: 'Cash',

  // Sources
  joinedLines: (first: string, second: string) => `${first} ↵ ${second}`,
  fromLines: (lines: readonly number[], text: string) =>
    lines.length === 1
      ? `Line ${lines[0] ?? ''}: “${text}”`
      : `Lines ${lines.join(', ')}: “${text}”`,
  notFound: 'Not found on the receipt.',
  editedRead: (value: string) => `Changed by you. Read as ${value}.`,
  editedNothingRead: 'Typed by you. Nothing was read here.',

  // Page
  beforeYouStartTitle: 'A first draft to check, not figures to trust',
  beforeYouStart:
    'Text recognition reads English only. The first receipt downloads the recognition engine and its English model (about 7 MB) from this site; your browser keeps them for next time. Printed receipts read best when flat, sharp, evenly lit and photographed square on: a tilt of a few degrees can part the prices from their words. Check every value against the paper before you use it.',
  dropTitle: 'Drop photos or scans of receipts',
  dropHint: 'JPG, PNG, WebP and other images your browser can open. Up to 20 at a time.',
  receipts: 'Receipts',
  emptyTitle: 'No receipts yet',
  emptyHint:
    'Add a photo of a receipt. Its merchant, date, totals, tax and line items appear here, ready to correct and export as CSV.',
  readSummary: (read: number, all: number) =>
    read === all
      ? `${pluralize(read, 'receipt')} read. Check the figures, then export.`
      : `${read} of ${pluralize(all, 'receipt')} read.`,
  readingFile: (position: number, all: number, name: string) =>
    `Reading receipt ${position} of ${all}: ${name}`,
  preparingPhoto: 'Preparing the photo',
  loadingEngine: 'Loading text recognition engine',
  stop: 'Stop',
  stopAll: 'Stop all',
  export: 'Export',
  exportHint:
    'The receipts file has one row per receipt with the values as they stand above, your corrections included. The line items go in a second file, each with the number of its receipt, as numbered above, and the name of the photo it came from.',
  downloadReceipts: (count: number) => `Receipts CSV (${pluralize(count, 'row')})`,
  downloadItems: (count: number) => `Line items CSV (${pluralize(count, 'row')})`,
  clearAll: 'Clear all',

  // One receipt
  receiptTitle: (position: number, name: string) => `Receipt ${position}: ${name}`,
  removeReceipt: (name: string) => `Remove ${name}`,
  waiting: 'Waiting to be read.',
  readingNow: 'Reading…',
  stopped: 'Stopped before it was read.',
  readAgain: 'Read it',
  confidence: (percent: number) =>
    `The engine is ${percent}% sure of the characters it read. Each value shows the line it came from.`,
  lowConfidence:
    'The text was hard to read, so expect mistakes. A sharper, flatter, better-lit photo usually helps.',
  notAReceiptTitle: 'This does not look like a receipt',
  notAReceipt:
    'No totals, tax or priced lines were found in the text, so every field is left empty rather than guessed. You can type the values in, or look at the recognised text below.',
  datePlaceholder: 'YYYY-MM-DD',
  notAnAmount: 'Not an amount. Write it like 12.50.',
  notAnAmountShort: 'Not an amount',
  ambiguousDateTitle: 'The day and month could be either way round',
  readAsMonthFirst: (iso: string, other: string) =>
    `Read month first, as ${iso}. Day first it would be ${other}.`,
  readAsDayFirst: (iso: string, other: string) =>
    `Read day first, as ${iso}. Month first it would be ${other}.`,
  readDayFirst: 'Read it day first',
  readMonthFirst: 'Read it month first',
  taxLines: (amounts: readonly string[]) =>
    `Tax is the sum of ${amounts.length} tax lines: ${amounts.join(' + ')}.`,
  totalsAddUp: (total: string) => `The subtotal, tax and tip add up to the total, ${total}.`,
  totalsDoNotAddUp: (expected: string, total: string) =>
    `The subtotal, tax and tip add up to ${expected}, not the total of ${total}. One of them was probably misread.`,
  itemsAddUp: (sum: string, what: string) =>
    `The line items add up to the ${what.toLowerCase()}, ${sum}.`,
  itemsDoNotAddUp: (sum: string, what: string, value: string) =>
    `The line items add up to ${sum}, not the ${what.toLowerCase()} of ${value}. A line may be missing or misread.`,
  lineItems: 'Line items',
  lineItemsCount: (count: number) => `Line items (${count})`,
  noItems: 'No priced lines were found above the totals.',
  itemDescription: (row: number) => `Item ${row} description`,
  itemQuantity: (row: number) => `Item ${row} quantity`,
  itemAmount: (row: number) => `Item ${row} amount`,
  removeItem: (row: number) => `Remove item ${row}`,
  description: 'Description',
  quantityShort: 'Qty',
  amount: 'Amount',
  addItem: 'Add a line item',
  recognisedText: 'Recognised text',
  copyText: 'Copy text',
  noText: 'No text was found in this picture.',

  // Errors
  emptyImage: 'This picture has no pixels to read.',
  couldNotRead: 'This picture could not be read for text.',
  couldNotReadDetail: 'Try a smaller photo, or crop it closer to the receipt.',
});
