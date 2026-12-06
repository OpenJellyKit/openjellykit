import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'quote-generator',
  category: 'business',
  title: 'Quote Generator',
  description:
    'Price a job with a quote or estimate that has a valid-until date and a signature block for the customer to accept.',
  intro:
    "Send a customer a clear price before you start the work. List each item or task with its quantity and price, add discounts and tax, set how long the price holds, and the quote prints with a short acceptance section where the customer signs, names themselves and dates it.\n\nAmounts are worked out with exact decimal arithmetic in the currency you choose. When the customer says yes, switch the Document menu to Invoice and the same details carry over. To keep the quote, save it as a PDF from your browser's print dialog.",
  keywords: [
    'estimate',
    'price quote',
    'quotation',
    'bid',
    'tender',
    'job estimate',
    'proposal pricing',
    'acceptance',
  ],
  faq: [
    {
      q: 'Is a quote the same as an estimate?',
      a: 'People use both words. A quote is usually a fixed price for the work described, while an estimate is a best guess that may change. Write which one it is in the notes, along with what is not included.',
    },
    {
      q: 'How does the customer accept it?',
      a: "The printed quote ends with lines for the customer's name, signature and date. They can sign a paper copy, or sign the PDF in a PDF reader that supports signatures.",
    },
    {
      q: 'Can I turn the quote into an invoice?',
      a: 'Yes. Pick Invoice from the Document menu and everything you typed stays. Change the number and the dates, then print it. Save a draft file first if you want to keep the quote as well.',
    },
    {
      q: 'Is anything stored?',
      a: 'No. The quote lives in this tab only. Use "Save draft" to download a file you can open again later.',
    },
  ],
  preset: { of: 'business/invoice-generator', values: { kind: 'quote' } },
});
