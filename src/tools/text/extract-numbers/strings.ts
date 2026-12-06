import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/extract-numbers', {
  separators: 'Number style',
  commaThousands: '1,234.5',
  periodThousands: '1.234,5',
  plain: '1234.5',
  separatorsHelp: 'How thousands and decimals are written in your text.',
  negatives: 'Read minus signs',
  negativesHelp: 'Off: −5 and -5 are listed as 5.',
  order: 'Order',
  asFound: 'As found',
  ascending: 'Smallest first',
  descending: 'Largest first',
  unique: 'Remove repeats',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste text that contains numbers',
  outputLabel: 'Numbers',
  noneFound: 'No numbers found.',
  summary: (count: number, sum: string, average: string, min: string, max: string) =>
    `${pluralize(count, 'number')}. Sum ${sum}, average ${average}, smallest ${min}, largest ${max}.`,
  sample:
    'Q3 report, 2,450 orders shipped (up 12.5% on Q2). Refunds: -38 orders, worth -1,204.75 in total.\nAverage basket 46.20; the largest single order was 1,980.00 and the smallest 3.5.\nTemperature in the warehouse ranged from −2 to 19 degrees.',
});
