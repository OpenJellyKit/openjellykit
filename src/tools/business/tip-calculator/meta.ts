import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'tip-calculator',
  category: 'business',
  title: 'Tip Calculator',
  description:
    'Work out the tip and the total for a bill at any percentage, and what each person pays when you split it.',
  intro:
    'Enter the bill, the tip percentage and how many people are paying. The calculator shows the tip, the total and each person’s share. When the total does not divide evenly to the cent, it says exactly who pays the extra cent, so the shares always add up.\n\nChoose to round each share up to a whole amount if you would rather not deal with coins; the extra goes to the tip and the real tip percentage is shown.',
  keywords: [
    'gratuity',
    'restaurant bill',
    'split the check',
    'per person',
    'how much to tip',
    'service charge',
    'tipping',
  ],
  related: [
    'business/split-bill-calculator',
    'business/discount-calculator',
    'business/vat-sales-tax-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'The tip is the bill times the percentage, rounded to the nearest cent. The total is the bill plus the tip.',
    'Splitting divides the total in whole cents. If cents are left over, that many people pay one cent more, so the shares add up to the total exactly.',
    'Rounding up raises each share to the next whole amount. The difference is added to the tip, and the tip as a share of the bill is recalculated.',
  ],
  faq: [
    {
      q: 'Should I tip on the amount before or after tax?',
      a: 'Customs differ. In the US many people tip on the pre-tax amount; elsewhere the total is common. Enter whichever amount you want the percentage applied to.',
    },
    {
      q: 'What tip percentage is usual?',
      a: 'It varies widely by country and by service. In the US 15 to 20% is common at restaurants; in many other countries service is included or a small rounding up is enough. The tool uses whatever you enter.',
    },
    {
      q: 'How many people can share a bill?',
      a: 'Up to 100. For a bill where people ordered different things, split each person’s items separately or use the split bill calculator.',
    },
  ],
});
