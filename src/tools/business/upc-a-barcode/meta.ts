import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'upc-a-barcode',
  category: 'business',
  title: 'UPC-A Barcode Generator',
  description:
    'Draw a UPC-A barcode from an 11- or 12-digit product number, with the check digit calculated or verified for you.',
  intro:
    'UPC-A is the 12-digit barcode found on products sold in the United States and Canada. Enter the first 11 digits and the check digit is added for you, or enter all 12 and the last digit is checked before the barcode is drawn, so a typing slip cannot reach your packaging.\n\nThe result has the familiar layout: long guard bars, the first and last digits printed outside the bars and two groups of five in between. Save it as a PNG or as an SVG that scales cleanly for print.',
  keywords: [
    'upc',
    'universal product code',
    'upc code',
    'gtin-12',
    'retail barcode',
    'amazon barcode',
    'upc check digit',
    'gs1 us',
  ],
  faq: [
    {
      q: 'How is the UPC-A check digit worked out?',
      a: 'Add the digits in odd positions (1st, 3rd … 11th) and multiply by 3, then add the digits in even positions. The check digit is what brings the total up to a multiple of ten. For 03600029145 the total is 58, so the check digit is 2.',
    },
    {
      q: 'Is a UPC-A the same as an EAN-13?',
      a: 'A UPC-A number is an EAN-13 number with a leading zero, and the bars are identical. Scanners worldwide read both. Use UPC-A where a North American retailer asks for it.',
    },
    {
      q: 'Can I invent a UPC for my product?',
      a: 'The barcode will scan, but retailers and marketplaces check that the number is licensed to your company by GS1 US. Use the number you were issued.',
    },
  ],
  preset: { of: 'business/barcode-generator', values: { format: 'upca', value: '03600029145' } },
});
