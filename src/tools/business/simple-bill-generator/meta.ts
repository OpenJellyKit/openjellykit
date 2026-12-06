import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'simple-bill-generator',
  category: 'business',
  title: 'Simple Bill Generator',
  description:
    'Write a quick, no-frills bill for a customer: items, quantities, prices and a total, printed or saved as a PDF.',
  intro:
    'For a market stall, a tutoring session or a small repair, a full invoice is more than you need. This bill has just a number, a date, who it is from and who it is for, and the items with their total, with tax switched off to start with.\n\nType the items and prices and the total updates as you go, worked out exactly. If you do charge tax, switch Prices to "Before tax" or "Including tax" and add a rate on each line. Print the bill or save it as a PDF from your browser\'s print dialog.',
  keywords: [
    'bill maker',
    'cash bill',
    'bill format',
    'customer bill',
    'quick invoice',
    'small business',
    'handwritten bill',
    'bill book',
  ],
  faq: [
    {
      q: 'What is the difference between this and the invoice generator?',
      a: 'It is the same editor, started with fewer fields and no tax. Pick Invoice from the Document menu to add a due date, a purchase order number, payment terms and part payments.',
    },
    {
      q: 'Can I add tax?',
      a: 'Yes. Set Prices to "Before tax" to add tax on top, or "Including tax" if your prices already contain it, then type a rate on each line.',
    },
    {
      q: 'How do I give it to my customer?',
      a: 'Print it, or press "Print or save as PDF" and choose "Save as PDF" to send it by message or email. Nothing leaves your device unless you send it.',
    },
  ],
  preset: { of: 'business/invoice-generator', values: { kind: 'bill', taxMode: 'none' } },
});
