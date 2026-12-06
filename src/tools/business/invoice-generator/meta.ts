import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'invoice-generator',
  category: 'business',
  title: 'Invoice Generator',
  description:
    'Write an invoice with line items, discounts and tax worked out to the cent, then print it or save it as a PDF.',
  intro:
    'Fill in who is billing whom, add your line items with quantity, unit price, an optional discount and a tax rate, and the invoice is laid out beside you as you type. Totals are worked out with exact decimal arithmetic, in any currency, with prices entered before or including tax, and part payments leave a balance due.\n\nTo keep it, press "Print or save as PDF": this opens your browser\'s own print dialog, where "Save as PDF" writes the file. The same editor also makes quotes, receipts, credit notes, purchase orders and packing slips; pick another document type at the top. Nothing is sent anywhere or stored by the page, so save a draft file if you want to carry on later.',
  keywords: [
    'bill template',
    'invoice template',
    'invoice maker',
    'billing',
    'freelance invoice',
    'tax invoice',
    'vat invoice',
    'line items',
    'pdf invoice',
    'printable invoice',
  ],
  related: [
    'business/quote-generator',
    'business/receipt-generator',
    'business/credit-note-generator',
    'business/vat-sales-tax-calculator',
    'business/amount-in-words',
    'business/timesheet-to-invoice',
  ],
  howItWorks: [
    'Every number is read as exact decimal text, never as a floating-point value, so 0.1 + 0.2 is 0.30 and a long invoice adds up to the cent.',
    "Each line is quantity times unit price, less its percentage discount, rounded once to the currency's smallest unit, half away from zero.",
    "Tax is worked out once per rate on the sum of that rate's lines. With prices including tax, the tax shown is the share of the price that is tax: amount × rate ÷ (100 + rate).",
    "The currency's number of decimals and the way amounts are written come from your browser: two for USD or EUR, none for JPY, three for KWD.",
    'Printing renders the document on its own, black on white, and hides the rest of the page, so the PDF holds the invoice and nothing else.',
  ],
  faq: [
    {
      q: 'How do I get a PDF?',
      a: 'Press "Print or save as PDF". It opens your browser\'s print dialog; choose "Save as PDF" (or "Microsoft Print to PDF" on Windows) as the printer. The PDF is made by your browser, so every language and script it can display prints correctly.',
    },
    {
      q: 'Is my invoice saved anywhere?',
      a: 'No. Everything stays in this tab and is gone when you close it. "Save draft" downloads a small file with your details and items, and "Open a saved draft" loads it back later, on any device.',
    },
    {
      q: 'Should I enter prices before or including tax?',
      a: 'Either. Choose "Before tax" and tax is added on top of each rate\'s lines, or "Including tax" and the total stays as entered with the tax it contains shown underneath. Choose "No tax" if you do not charge any.',
    },
    {
      q: 'How are amounts rounded?',
      a: "Each line is rounded once to the cent (or the currency's smallest unit), half away from zero, and tax is rounded once per rate. Unit prices may have up to six decimals, quantities too, so 0.125 per item or 1.5 hours both work.",
    },
    {
      q: 'What are the limits?',
      a: 'Up to 200 lines, quantities and unit prices up to 999,999,999 with six decimals, discount and tax rates from 0 to 100%, and totals under a trillion. Type numbers with a dot or a comma for decimals and no thousands separators.',
    },
    {
      q: 'Can I add my logo?',
      a: 'Not yet. Your business name and address print at the top of the document in the From block.',
    },
  ],
});
