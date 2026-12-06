import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ean-13-barcode',
  category: 'business',
  title: 'EAN-13 Barcode Generator',
  description:
    'Turn a 12- or 13-digit product number into a scannable EAN-13 barcode, with the check digit worked out or verified.',
  intro:
    'EAN-13 is the barcode on most retail products sold outside North America, and the format of an ISBN on the back of a book. Type the first 12 digits of the number and the 13th, the check digit, is calculated for you; type all 13 and the tool confirms the last one is right before drawing anything.\n\nThe barcode follows the standard layout, with longer guard bars and the digits printed in three groups underneath. Download it as a PNG or as an SVG for packaging artwork.',
  keywords: [
    'ean13',
    'european article number',
    'gtin-13',
    'retail barcode',
    'product barcode',
    'isbn barcode',
    'check digit calculator',
    'gs1',
  ],
  faq: [
    {
      q: 'How is the EAN-13 check digit calculated?',
      a: 'Starting from the rightmost of the first 12 digits, multiply digits alternately by 3 and 1 and add them up. The check digit is whatever brings that total to the next multiple of ten. For 590123412345 the total is 83, so the check digit is 7.',
    },
    {
      q: 'Where do I get an EAN-13 number?',
      a: 'From GS1, the organisation that issues retail product numbers, usually through your country’s GS1 office. Shops check that a number is registered to you, so making up a number is not enough to sell through them.',
    },
    {
      q: 'Can I make an ISBN barcode with this?',
      a: 'Yes. A 13-digit ISBN starting 978 or 979 is an EAN-13 number; enter it without hyphens. The price add-on that some books carry beside the main barcode is not drawn.',
    },
  ],
  preset: { of: 'business/barcode-generator', values: { format: 'ean13', value: '590123412345' } },
});
