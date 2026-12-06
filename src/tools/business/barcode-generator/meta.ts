import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'barcode-generator',
  category: 'business',
  title: 'Barcode Generator',
  description:
    'Make Code 128, Code 39, EAN-13, EAN-8 and UPC-A barcodes with your own size, colors and text, as PNG or SVG.',
  intro:
    'Choose a barcode type, type what it should hold and download it as a PNG image or a sharp SVG for print. Code 128 takes any plain text, such as order numbers, shipping references and asset tags. Code 39 takes capitals and digits, as many older scanners expect. EAN-13, EAN-8 and UPC-A are the retail product codes.\n\nFor the retail codes, type the number without its last digit and the check digit is worked out for you; type the full number and it is checked. Bar width, height, quiet zone, the text underneath and the colors are all adjustable, with warnings when a choice would make the code hard to scan.',
  keywords: [
    'code 128',
    'code 39',
    'ean barcode',
    'upc barcode',
    'barcode maker',
    'product barcode',
    'shipping label',
    'asset tag',
    'svg barcode',
    'check digit',
  ],
  related: [
    'business/ean-13-barcode',
    'business/upc-a-barcode',
    'social/qr-code-generator',
    'business/qr-code-scanner',
    'business/packing-slip-generator',
  ],
  howItWorks: [
    'The bar pattern is computed by the open-source jsbarcode encoder in your browser, then drawn by this page onto a canvas for the PNG and written out as rectangles for the SVG.',
    'EAN-13, EAN-8 and UPC-A share one check-digit rule: alternate digits are weighted 3 and 1 from the right, and the check digit brings the total up to a multiple of ten.',
    'Code 128 switches between its character sets automatically, so long runs of digits are packed two to a symbol and the barcode stays short.',
    'Sizes are whole pixels, so every bar lands exactly on the pixel grid and edges stay crisp.',
  ],
  faq: [
    {
      q: 'Can I use these barcodes on products I sell in shops?',
      a: 'The barcode will scan, but retailers only accept EAN and UPC numbers that are registered to your company with GS1. This tool draws the number you give it; it does not issue numbers.',
    },
    {
      q: 'Which type should I choose?',
      a: 'For your own labels, stock and shipping references, use Code 128: it holds letters, digits and punctuation and is compact. Use EAN-13 or UPC-A only for registered retail product numbers, and Code 39 when an older system requires it.',
    },
    {
      q: 'What can each type hold?',
      a: 'Code 128 takes up to 80 printable plain ASCII characters, Code 39 up to 80 capitals, digits, spaces and - . $ / + %, and the retail codes their fixed number of digits. Accented letters and emoji cannot be encoded in these formats.',
    },
    {
      q: 'PNG or SVG?',
      a: 'SVG stays sharp at any size and suits print and design software. PNG suits documents and web pages; download it at the bar width you need rather than scaling it up later, which blurs the bars.',
    },
  ],
  produces: { kinds: ['image/png', 'image/svg+xml'] },
});
