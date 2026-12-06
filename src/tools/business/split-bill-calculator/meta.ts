import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'split-bill-calculator',
  category: 'business',
  title: 'Split Bill Calculator',
  description:
    'Split a restaurant bill with tax and tip between friends, evenly or by what each person ordered, with shares that add up to the cent.',
  intro:
    'Enter the bill, the number of people, the tax rate and the tip to see what everyone owes. Or switch to a split by item: list what each person had, add a Shared line for the dishes everyone ate, and tax and tip are shared out in proportion to each order.\n\nShares are worked in cents and always add up to the bill exactly. You can also round every share up to a whole amount, and the tool shows how much extra that collects. The link in your address bar reopens the same split, so you can send it to the table.',
  keywords: [
    'divide bill',
    'restaurant bill',
    'dinner',
    'tip',
    'tax',
    'per person',
    'share cost',
    'group meal',
    'itemized split',
    'who owes what',
    'check splitter',
    'go dutch',
  ],
  related: [
    'business/tip-calculator',
    'business/vat-sales-tax-calculator',
    'business/discount-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'Tax is the rate applied to the food and drink total. The tip is a percentage of that total, or of the total after tax if you choose.',
    'In an even split the grand total is divided by the number of people. When it does not divide to the cent, the first people pay one cent more so the shares add up exactly.',
    'In a split by item, each line is one person: a name, a colon and their prices. A line named Shared is divided evenly between everyone else.',
    'Tax and tip are shared in proportion to what each person had, so a bigger order carries a bigger part of both.',
    'Rounding up to whole rounds each share up to the next whole unit of money and reports the surplus collected.',
  ],
  faq: [
    {
      q: 'How do I write the items?',
      a: 'One person per line, like “Sam: 12.50 + 4”. Separate prices with + or spaces and use a dot for decimals; a currency sign before or after a price is ignored. Lines with the same name are added together.',
    },
    {
      q: 'Should the tip be on the amount before or after tax?',
      a: 'Etiquette guides usually suggest tipping on the amount before tax, which is the default here. Choose After tax if you prefer to tip on everything the receipt shows.',
    },
    {
      q: 'What if the prices already include tax?',
      a: 'Leave the tax at 0%. Many countries show prices with tax included, and the tool then only adds the tip.',
    },
    {
      q: 'Are there limits?',
      a: 'A bill can be split between up to 500 people, the item list can be up to 10,000 characters, and the food and drink total can be up to one billion. Amounts are worked to two decimal places.',
    },
    {
      q: 'Is anything I type sent anywhere?',
      a: 'No. The calculation runs in your browser. The amounts and names are kept in the part of the address after the # sign, which browsers do not send to the server, so the link can be shared and reopened.',
    },
  ],
});
