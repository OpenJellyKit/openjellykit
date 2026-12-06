import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/scientific-notation', {
  number: 'Number',
  numberHelp:
    'A decimal (0.000045), E notation (4.5e-5) or a power of ten (4.5 × 10^-5 or 4.5 × 10⁻⁵).',
  numberPlaceholder: '0.000045',
  precision: 'Digits',
  asEntered: 'As entered',
  round: 'Round',
  figures: 'Significant figures',
  figuresHelp: (max: number) => `A whole number from 1 to ${max}.`,
  inputTitle: 'Convert',
  resultTitle: 'Notations',

  badFigures: (max: number) => `Choose a whole number of significant figures from 1 to ${max}.`,
  scientific: 'Scientific notation',
  eNotation: 'E notation',
  engineering: 'Engineering notation',
  engineeringE: 'Engineering E notation',
  si: 'With an SI prefix',
  siValue: (mantissa: string, symbol: string) => (symbol ? `${mantissa} ${symbol}` : mantissa),
  noSi: 'Outside the SI prefixes (10⁻³⁰ to 10³⁰)',
  plain: 'Decimal',
  notShown: 'Too long to write out in full',
  order: 'Order of magnitude',
  figuresKept: 'Significant figures',
  allTitle: 'All notations',
  summary: (input: string, scientific: string) => `${input} = ${scientific}`,
  summaryZero: 'Zero is written 0 in every notation.',
  uncertainNote: (from: string, to: string) =>
    `The trailing zeros of ${from} were read as placeholders. If they were measured, write ${to} or choose Round to keep them.`,
  plainAmbiguous:
    'The plain decimal cannot show that its final zeros are significant; the scientific form can.',
  padded: 'Zeros were added to reach the number of significant figures you chose.',
});
