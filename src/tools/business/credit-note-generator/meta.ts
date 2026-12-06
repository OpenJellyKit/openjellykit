import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'credit-note-generator',
  category: 'business',
  title: 'Credit Note Generator',
  description:
    'Issue a credit note that names the original invoice and records a refund, a return or a billing correction.',
  intro:
    'When an invoice was too high, goods came back or a customer is owed a refund, you do not edit the old invoice: you issue a credit note against it. This tool starts with the credit note layout, with a field for the original invoice number, a reason, and the lines being credited with their tax.\n\nEnter the amounts being credited as ordinary positive numbers; the document is titled a credit note and its total reads "Total credit". If the original invoice number is missing, the tool reminds you. Save the credit note as a PDF from your browser\'s print dialog.',
  keywords: [
    'credit memo',
    'refund note',
    'returns',
    'billing correction',
    'invoice adjustment',
    'negative invoice',
    'credit invoice',
    'vat credit',
  ],
  faq: [
    {
      q: 'Should the amounts be negative?',
      a: 'No. Write the amounts being credited as positive numbers, as most accounting systems expect on a credit note. The title and the "Total credit" line say which way the money goes.',
    },
    {
      q: 'What should a credit note include?',
      a: 'Its own number and date, the number of the invoice it corrects, who it is for, what is credited with any tax, and why. Some countries ask for more, such as tax registration numbers; add those to the From and To blocks.',
    },
    {
      q: 'Can I credit only part of an invoice?',
      a: 'Yes. List only the lines, or the part of a line, being credited. A partial quantity such as 0.5 works, and tax is worked out on what you list.',
    },
  ],
  preset: { of: 'business/invoice-generator', values: { kind: 'credit-note' } },
});
