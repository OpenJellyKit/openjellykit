import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'receipt-generator',
  category: 'business',
  title: 'Receipt Generator',
  description:
    'Make a payment receipt showing who paid, how they paid, what for and the amount received, and save it as a PDF.',
  intro:
    'Give a customer proof that they paid you. Enter your details and theirs, the date the money arrived, the payment method (cash, card, bank transfer) and what the payment covered, and the receipt shows the full total as the amount paid. Add the invoice number it settles if there was one.\n\nThe receipt is plain and carries only what you type, with no store branding. Totals and tax are worked out exactly in your currency. Print it, or choose "Save as PDF" in your browser\'s print dialog to send it by email.',
  keywords: [
    'payment receipt',
    'cash receipt',
    'proof of payment',
    'paid invoice',
    'rent receipt',
    'donation receipt',
    'sales receipt',
    'acknowledgement of payment',
  ],
  faq: [
    {
      q: 'Can I record a part payment?',
      a: 'A receipt shows the full total as paid. For a part payment, list just the amount received as a line (for example "Deposit on invoice 1042"), or use the Invoice document, which shows an amount already paid and the balance due.',
    },
    {
      q: 'Is this a tax receipt?',
      a: 'It shows tax per rate when you enter tax rates, but whether it meets the rules for a tax or donation receipt where you are depends on local law. Check what details your tax authority requires and add them in the notes.',
    },
    {
      q: "Can I make a receipt that looks like a shop's?",
      a: "No. This tool makes a receipt for your own payments, with your own details. Making a receipt in someone else's name to deceive is fraud.",
    },
    {
      q: 'Where does the receipt go?',
      a: 'Nowhere but your printer or a PDF you save from the print dialog. Nothing is uploaded or stored.',
    },
  ],
  preset: { of: 'business/invoice-generator', values: { kind: 'receipt' } },
});
