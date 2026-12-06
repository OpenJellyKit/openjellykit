import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'expense-report',
  category: 'business',
  title: 'Expense Report Maker',
  description:
    'List expenses with dates, categories and amounts, attach receipt photos or PDFs, and get totals as a PDF or CSV.',
  intro:
    'Add each expense with its date, category, description and amount, and attach the receipt: a phone photo, a screenshot or a PDF. Dropping several receipts at once adds one expense for each, ready for you to fill in. The summary totals everything by category as you type.\n\nDownload a PDF report with a numbered list of expenses, the totals by category and every receipt on the pages after it, each labelled A1, A2 and so on to match its line; or a CSV for a spreadsheet or an accounting system. Receipts and amounts stay in this page and are never uploaded.',
  keywords: [
    'expense claim',
    'reimbursement form',
    'travel expenses',
    'receipt tracker',
    'expense sheet',
    'business expenses',
    'claim form pdf',
    'per diem',
  ],
  related: [
    'business/timesheet-to-invoice',
    'business/receipt-generator',
    'business/invoice-generator',
    'business/vat-sales-tax-calculator',
    'business/split-bill-calculator',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Amounts are added exactly in cents, so 0.10 plus 0.20 is 0.30. A negative amount records a refund. Expenses are listed by date.',
    'Receipt photos are scaled to at most 2,000 pixels on the long side and saved as JPEG when you add them, which keeps them sharp in print and the PDF a sensible size. PDF receipts keep all their pages.',
    'The PDF is laid out on A4 or Letter. Its table runs over as many pages as it needs, then each receipt follows on its own page with its reference and file name.',
    'The CSV has one row per expense with its receipt reference, then the totals by category.',
  ],
  faq: [
    {
      q: 'How many receipts can I attach?',
      a: 'Up to 100 receipts of up to 25 MB each and 200 MB in all, and up to 300 expenses in one report. Photos shrink a lot when they are prepared, so the PDF is usually far smaller than the files you added.',
    },
    {
      q: 'Why is a receipt refused?',
      a: 'Password-protected PDFs cannot be copied into the report: remove the password or attach a screenshot. HEIC photos from an iPhone open in every browser, decoded on this device.',
    },
    {
      q: 'Can the PDF contain any language?',
      a: 'The PDF uses the standard PDF fonts, which cover English and Western European languages. If a description uses other characters, the tool lists them so you can change them, and the CSV keeps every character.',
    },
    {
      q: 'Is my report saved?',
      a: 'No. Everything stays in this page while it is open and is gone when you close it. Download the PDF or CSV before you leave.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'application/pdf'],
    action: 'Add as receipts',
    intent: 'create',
    relevance: 10,
    mixedKinds: true,
  },
  produces: { kinds: ['application/pdf', 'text/csv'] },
  limits: {
    maxInputBytes: 25 * 1024 * 1024,
    maxFiles: 100,
    maxTotalBytes: 200 * 1024 * 1024,
  },
});
