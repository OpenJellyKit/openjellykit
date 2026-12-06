import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'packing-slip-generator',
  category: 'business',
  title: 'Packing Slip Generator',
  description:
    'Print a packing slip listing the items, SKUs and quantities in a shipment, with no prices, to go in the box.',
  intro:
    "A packing slip travels inside the parcel so the person unpacking it can check that everything arrived. It lists what was shipped, with SKUs and quantities, and deliberately leaves out prices, which matters when the parcel is a gift or goes to a warehouse.\n\nEnter the ship-from and ship-to addresses, the order number, the ship date and how it was sent, then the items. The slip prints a total quantity at the bottom. Print it, or save it as a PDF from your browser's print dialog.",
  keywords: [
    'packing list',
    'delivery note',
    'shipping list',
    'dispatch note',
    'shipment contents',
    'order fulfilment',
    'gift receipt',
    'sku list',
  ],
  faq: [
    {
      q: 'Why are there no prices?',
      a: 'A packing slip is for checking the contents, not for payment, and the recipient may not be the buyer. Prices typed under another document type are kept but never printed on the slip.',
    },
    {
      q: 'Is a packing slip the same as a packing list for export?',
      a: 'Not quite. An export packing list usually adds weights, dimensions and package marks. Put those in the item descriptions or the notes if you need them; this tool does not total weights.',
    },
    {
      q: 'Can quantities have decimals?',
      a: 'Yes, up to six decimal places, for goods sold by length or weight. The total quantity adds them exactly.',
    },
  ],
  preset: { of: 'business/invoice-generator', values: { kind: 'packing-slip' } },
});
