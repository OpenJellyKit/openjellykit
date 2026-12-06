import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'receipt-scanner',
  category: 'business',
  title: 'Receipt Scanner: Totals and Tax to CSV',
  description:
    'Read a photo of a receipt with on-device OCR and pull out the merchant, date, totals, tax and line items into a table you can correct and export as CSV.',
  intro:
    'Turn a pile of paper receipts into rows for a spreadsheet or an expense claim. Add photos or scans, and each one becomes a small form with its merchant, date, currency, subtotal, tax, tip, total, payment method and line items filled in where they could be read. Every value shows the line of text it came from, so checking it against the paper is quick, and anything can be corrected before you download the CSV.\n\nThe reading is heuristic: it finds amounts and the words beside them in text recognised from a picture. It works well on flat, sharp, printed receipts and less well on crumpled, faded or handwritten ones, so treat the result as a first draft. The photos are read in your browser and are never uploaded.',
  keywords: [
    'receipt ocr',
    'expense tracking',
    'scan receipts',
    'receipt to excel',
    'receipt reader',
    'extract receipt data',
    'bookkeeping',
    'expense claim',
    'sales tax',
    'vat receipt',
  ],
  related: [
    'business/expense-report',
    'image/image-to-text',
    'business/vat-sales-tax-calculator',
    'image/image-cropper',
    'business/receipt-generator',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The first time, the text recognition engine and its English model (about 7 MB) are downloaded from this site and kept by your browser, so later receipts, and later visits, start at once.',
    'Each photo is turned upright as the camera recorded it and scaled down to at most 12 megapixels, which keeps the print legible and stays within what a phone can draw. The engine then reads its text in a background worker.',
    'Lines are sorted into items and summary lines by their words (subtotal, tax, VAT, tip, total, change, card names), allowing for common misreadings such as T0TAL, S for a dollar sign or a comma for the decimal point.',
    'Cash tendered and change are kept out of the total, several tax lines are added together, and the subtotal, tax, tip and items are checked against the total so that a misread figure stands out.',
    'You correct anything in place, then download one CSV with a row per receipt and a second with every line item. Cells that a spreadsheet would run as a formula are written as plain text.',
  ],
  faq: [
    {
      q: 'How accurate is it?',
      a: 'On a flat, sharp photo of a printed receipt most values come out right, but not all of them, and crumpled, faded, tilted or thermal-paper receipts read worse: a photo a few degrees off square can lose the words at the start of each line, and the totals with them. That is why every value shows its source line and the totals are checked against each other. Treat the table as a draft to check, not as bookkeeping to trust.',
    },
    {
      q: 'Which languages and currencies does it read?',
      a: 'The text recognition reads English only. Amounts are read with two decimals, written with a point or a comma; the currency is the code printed on the receipt (USD, EUR, GBP…) or else its sign, and is left empty when neither appears.',
    },
    {
      q: 'How does it decide whether 04/03/2026 is April or March?',
      a: 'When both numbers could be the month, it follows another date on the same receipt that can be read only one way, then the currency (euro, pound and some others suggest day first), and otherwise reads month first. It says which reading it took and offers the other one with a single button; you can also fix the order in the options.',
    },
    {
      q: 'What happens with a picture that is not a receipt?',
      a: 'If no totals, tax or priced lines are found, every field is left empty and the tool says so, rather than inventing a merchant or a date. The recognised text is still there to read or copy.',
    },
    {
      q: 'How many receipts can I add, and how large?',
      a: 'Up to 20 pictures at a time, each up to 50 MB, read one after another. Larger photos are scaled down to 12 megapixels before reading. You can stop the reading at any point.',
    },
    {
      q: 'Are my receipts uploaded anywhere?',
      a: 'No. The photos are decoded and read in your browser, and the CSV files are made there too. After the first run the engine is saved, so the tool also works without a connection.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 20,
    action: 'Extract receipt data',
    intent: 'extract',
    relevance: 40,
    prefersMany: true,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, maxFiles: 20, warnBytes: 25 * 1024 * 1024 },
});
