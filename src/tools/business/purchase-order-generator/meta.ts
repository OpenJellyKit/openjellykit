import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'purchase-order-generator',
  category: 'business',
  title: 'Purchase Order Generator',
  description:
    'Create a purchase order for a supplier with SKUs, prices, a delivery date, a delivery address and delivery terms.',
  intro:
    "A purchase order tells a supplier exactly what you want to buy, at what price and where and when to deliver it, and gives both sides a number to match the invoice against. Here you are the buyer: enter your details, the supplier's, the delivery address and date, and each item with its SKU, quantity and agreed price.\n\nDelivery terms go in the Incoterms and shipping method fields, and payment terms print beside them. Totals and tax are worked out exactly. Send the PO as a PDF saved from your browser's print dialog.",
  keywords: [
    'po',
    'purchase requisition',
    'supplier order',
    'vendor order',
    'procurement',
    'order form',
    'delivery terms',
    'sku',
  ],
  faq: [
    {
      q: 'What is a purchase order number for?',
      a: 'The supplier quotes it on their invoice and delivery note, so you can match what arrived and what you are billed against what you ordered. Use any numbering you like, as long as each order has its own.',
    },
    {
      q: 'Where do delivery terms go?',
      a: 'Use the Incoterms field for the rule and place ("DAP our warehouse"), the shipping method field for the carrier or service, and the delivery date for when you need it. Anything else, such as delivery hours, goes in the notes.',
    },
    {
      q: 'Can I turn it into a packing slip later?',
      a: 'Yes. Pick Packing slip from the Document menu: the items and SKUs stay, and prices are left off.',
    },
  ],
  preset: { of: 'business/invoice-generator', values: { kind: 'purchase-order' } },
});
