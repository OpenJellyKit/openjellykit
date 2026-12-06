import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/significant-figures', {
  number: 'Number',
  numberHelp: 'As written, with any trailing zeros: 0.004560, 1200, 1.20e3 or 6.02 × 10^23.',
  numberPlaceholder: '0.004560',
  figures: 'Round to significant figures',
  figuresHelp: (max: number) => `A whole number from 1 to ${max}.`,
  mode: 'When exactly halfway',
  halfUp: 'Round half up',
  halfEven: 'Round half to even',
  inputTitle: 'Number',
  resultTitle: 'Significant figures',

  badFigures: (max: number) => `Choose a whole number of significant figures from 1 to ${max}.`,
  count: 'Significant figures',
  countRange: (min: number, max: number) => `${min} to ${max}`,
  decimalPlaces: 'Decimal places',
  digitsTitle: 'Significant digits highlighted',
  legend:
    'Highlighted digits are significant. Leading zeros only place the decimal point and never count.',
  uncertainNote: (zeros: number) =>
    zeros === 1
      ? 'The final zero of a whole number written without a decimal point is ambiguous: it may be measured or only a placeholder. Write 1200. or 1.200 × 10³ to show it counts.'
      : `The final ${zeros} zeros of a whole number written without a decimal point are ambiguous: they may be measured or only placeholders. Write 1200. or 1.200 × 10³ to show they count.`,
  zeroNote:
    'Zero has no significant figures under the usual rules: none of its digits is non-zero. Its precision is given by its decimal places instead.',
  roundedTitle: (figures: number) =>
    figures === 1 ? 'Rounded to 1 significant figure' : `Rounded to ${figures} significant figures`,
  plain: 'Decimal',
  scientific: 'Scientific notation',
  eNotation: 'E notation',
  notShown: 'Too long to write out in full',
  plainAmbiguous:
    'The plain decimal cannot show that its final zeros are significant; the scientific form can.',
  padded: 'The number had fewer significant figures, so zeros were added to reach the count.',
  summary: (count: number) =>
    count === 1
      ? 'This number has 1 significant figure.'
      : `This number has ${count} significant figures.`,
  summaryRange: (min: number, max: number) =>
    `This number has ${min} to ${max} significant figures, depending on its trailing zeros.`,
  summaryZero: 'Zero has no significant figures.',
});
