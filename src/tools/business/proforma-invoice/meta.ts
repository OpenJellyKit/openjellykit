import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'proforma-invoice',
  category: 'business',
  title: 'Proforma Invoice Generator',
  description:
    'Prepare a proforma invoice with a validity date, Incoterms, ship-to address and shipping method, ready to print as a PDF.',
  intro:
    'A proforma invoice is the advance bill a seller sends before the goods ship: the buyer uses it to arrange payment, an import licence or a letter of credit, and customs brokers often ask for one. It looks like an invoice but is not a demand for payment.\n\nThis tool starts with the proforma layout: the buyer and a separate ship-to address, the date the prices are valid until, your order reference, the Incoterms rule ("FOB Shanghai", "DAP Rotterdam") and how the goods travel. Line totals and tax are worked out exactly. Save it as a PDF through your browser\'s print dialog.',
  keywords: [
    'pro forma',
    'advance invoice',
    'customs invoice',
    'export',
    'incoterms',
    'letter of credit',
    'import licence',
    'shipping quote',
  ],
  faq: [
    {
      q: 'What is the difference between a proforma invoice and an invoice?',
      a: 'A proforma invoice is a good-faith statement of what will be supplied and at what price, issued before delivery. It is not a request for payment and is not normally recorded in the accounts. Once the goods ship, issue a final invoice; pick Invoice from the Document menu and your details stay filled in.',
    },
    {
      q: 'Which Incoterms rule should I write?',
      a: 'The one agreed with the buyer, followed by the named place, for example "FOB Shanghai" or "DAP Rotterdam". This tool prints what you type; it does not check the rule or work out freight and duty.',
    },
    {
      q: 'Does it work out duty or shipping costs?',
      a: 'No. Add freight or insurance as their own lines if you charge them, with a tax rate of 0 where none applies.',
    },
    {
      q: 'How do I save it as a PDF?',
      a: 'Press "Print or save as PDF" and choose "Save as PDF" as the printer in your browser\'s print dialog. Nothing is uploaded.',
    },
  ],
  preset: { of: 'business/invoice-generator', values: { kind: 'proforma' } },
});
