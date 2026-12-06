import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'vat-sales-tax-calculator',
  category: 'business',
  title: 'VAT and Sales Tax Calculator',
  description:
    'Add VAT, GST or sales tax to a price, or take it out of a tax-inclusive price, at any rate you enter.',
  intro:
    'Choose whether to add tax to a price or remove it from one that already includes it, then enter the amount and the rate. You get the net price, the tax and the gross price, always adding up to the cent.\n\nIt works for any value-added tax, goods and services tax or sales tax, because you supply the rate. Removing tax is the step people most often get wrong: taking 20% off a price that includes 20% VAT gives the wrong answer, and the calculator shows why.',
  keywords: [
    'add vat',
    'remove vat',
    'reverse vat',
    'gst',
    'tax inclusive',
    'tax exclusive',
    'net to gross',
    'gross to net',
    'price before tax',
  ],
  related: [
    'business/discount-calculator',
    'business/profit-margin-calculator',
    'business/invoice-generator',
    'calc/percentage-calculator',
    'business/tip-calculator',
  ],
  howItWorks: [
    'Adding tax: the tax is the net price times the rate, rounded to the cent, and the gross is the net plus the tax.',
    'Removing tax: the net price is the gross divided by one plus the rate, rounded to the cent, and the tax is what is left. At 20%, a gross of 120 divides by 1.2 to give 100.',
    'Figures are worked in whole cents so that net plus tax always equals the gross exactly.',
  ],
  faq: [
    {
      q: 'Why is removing 20% VAT not the same as taking 20% off?',
      a: 'The 20% was charged on the net price, which is smaller than the gross. So the tax is 20/120, or one sixth, of a VAT-inclusive price. Taking 20% off 120 gives 96, but the net price is 100.',
    },
    {
      q: 'Which rate should I use?',
      a: 'The one that applies to the goods or service where it is sold. Rates vary by country, by state or city for sales tax, and by product, so check with the tax authority. The tool does not look rates up.',
    },
    {
      q: 'Does it round the same way as my invoices?',
      a: 'It rounds the one figure that is calculated to the nearest cent, half up. Invoicing software that rounds tax per line rather than on the total can differ by a cent or so on multi-line invoices.',
    },
  ],
});
