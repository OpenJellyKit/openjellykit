import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'timesheet-to-invoice',
  category: 'business',
  title: 'Timesheet to Invoice',
  description:
    'Turn logged hours and hourly rates into an invoice with one line per day, per task or per entry, as a PDF or CSV.',
  intro:
    'Paste your timesheet (straight from a spreadsheet or a time tracker export) or type it, one entry per line with the date, the task and the hours, and this tool turns it into an invoice. Group the work into one line per day, one per task or one per entry, round each entry up to 6, 15 or 30 minutes if your contract says so, add VAT, GST or sales tax, and download a clean PDF or a CSV.\n\nAmounts are worked out exactly from the minutes, not from rounded hours, and an entry can carry its own rate when some work is billed differently. Nothing you enter leaves the page.',
  keywords: [
    'hours to invoice',
    'freelance invoice',
    'billable hours',
    'time tracking invoice',
    'consultant invoice',
    'hourly billing',
    'invoice pdf',
    'contractor invoice',
    'work log',
  ],
  related: [
    'business/invoice-generator',
    'business/freelance-rate-calculator',
    'business/amount-in-words',
    'business/expense-report',
    'business/vat-sales-tax-calculator',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each line is a date, a task and the hours, separated by commas, semicolons or tabs, with an optional rate at the end. Hours can be written 2.5, 2:30 or 2h 30m. A heading row is skipped.',
    'Dates are read as year first (2026-11-03) unless you choose day-first or month-first for dates like 03/11/2026, so a date is never guessed.',
    'Entries are grouped by day, by task (ignoring capitals) or kept apart; work at different rates always stays on separate lines. Each line is priced once from its exact minutes, then tax is added and rounded to the cent.',
    'The PDF is laid out on A4 or Letter with your details, the client, the dates, the lines, the totals and your payment details, and runs over as many pages as it needs.',
  ],
  faq: [
    {
      q: 'Why do the hours on a line not multiply exactly to its amount?',
      a: 'Hours are shown to two decimals, but amounts come from the exact minutes. Twenty minutes is 0.33 hours on the invoice and costs a third of the hourly rate, so three such lines of 20 minutes at 100 an hour total 100.00 when grouped, rather than 99.00.',
    },
    {
      q: 'Can the PDF contain any language?',
      a: 'The PDF uses the standard PDF fonts, which cover English and Western European languages. If a name or task uses other characters, the tool lists them and offers the CSV, which keeps every character.',
    },
    {
      q: 'How long can the timesheet be?',
      a: 'Up to 5,000 entries and 1 MB of text, which covers years of daily entries. The preview shows the first 300 invoice lines; the PDF and CSV hold all of them.',
    },
    {
      q: 'Is anything saved or uploaded?',
      a: 'No. Your details and timesheet stay in this page and are gone when you close it. Download the PDF or CSV to keep the invoice.',
    },
  ],
  produces: { kinds: ['application/pdf', 'text/csv'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
