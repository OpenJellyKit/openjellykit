import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'shoe-size-converter',
  category: 'calc',
  title: 'Shoe Size Converter',
  description:
    'Convert shoe sizes between US, UK, EU and Japanese sizes or foot length in centimetres, for men, women and kids.',
  intro:
    'Choose men, women or kids, the system your size is in and the size itself. The converter gives the nearest US, UK, EU and Japanese size, the foot length in centimetres, millimetres and inches, and a chart of the whole range for that group.\n\nKids sizes follow the children’s scale up to 13½ and then the big kids scale (1Y and up in the US). Every figure is an estimate: brands cut their shoes differently, so use this to narrow down a size, not to replace a brand’s own chart.',
  keywords: [
    'shoe size chart',
    'us to eu shoe size',
    'uk to us shoe size',
    'eu to uk shoe size',
    'mondopoint',
    'foot length',
    'japanese shoe size',
    'kids shoe size',
    'womens shoe size',
    'mens shoe size',
    'sneaker size',
  ],
  related: [
    'calc/length-converter',
    'calc/unit-converter',
    'calc/bmi-calculator',
    'calc/cooking-converter',
    'calc/rounding-calculator',
  ],
  howItWorks: [
    'Every size is tied to a length. UK sizes step by a third of an inch, with adult size 0 at a last of 8⅓ inches; EU sizes step by two thirds of a centimetre from zero.',
    'The last, the mould a shoe is made on, is taken as 1 cm longer than the foot. Japanese and Mondopoint sizes are the foot length itself.',
    'US men’s sizes are one above UK, women’s two above. US children’s sizes are half a size above UK children’s, and the big kids scale continues after 13½C.',
    'Results are rounded to the nearest half size, the steps shoes are sold in; the calculated value is shown next to each.',
  ],
  faq: [
    {
      q: 'Why does my shoe size differ from what this says?',
      a: 'There is no single standard. Brands use their own lasts and charts, and sports shoes, boots and sandals of one brand can fit differently. These figures follow the traditional definitions and are usually within half a size of a brand’s chart, sometimes a full size off.',
    },
    {
      q: 'How do I measure my foot?',
      a: 'Stand on a sheet of paper with your heel against a wall, mark the tip of your longest toe and measure from the wall to the mark. Measure both feet in the evening, use the longer one, and choose the Japanese or centimetre system to enter it.',
    },
    {
      q: 'What is the difference between US men’s and women’s sizes?',
      a: 'The same foot is about one and a half to two sizes larger in US women’s sizes. This converter uses two, the most common rule. UK and EU sizes are the same for men and women.',
    },
    {
      q: 'What range of sizes does it cover?',
      a: 'Adult charts cover feet from 20.5 cm to 35 cm for men and to 33 cm for women; the kids chart covers 9.5 cm to 26 cm. Sizes outside that are refused with a message.',
    },
  ],
});
