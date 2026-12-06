import { defineStrings } from '@/lib/strings';

/*
 * The word lists are space-separated so that a translation replaces whole
 * lists, not single entries. Their order is significant.
 */
export const s = defineStrings('engines/number-words', {
  units:
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen',
  tens: 'twenty thirty forty fifty sixty seventy eighty ninety',
  scales:
    'thousand million billion trillion quadrillion quintillion sextillion septillion octillion nonillion decillion',
  ordinalIrregular:
    'one:first two:second three:third five:fifth eight:eighth nine:ninth twelve:twelfth',
  /** Ordinal endings: "fourth", and "twentieth" for a word ending in y. */
  ordinalSuffix: 'th',
  ordinalAfterY: 'ieth',
  hundred: 'hundred',
  and: 'and',
  minus: 'minus',
  point: 'point',
  enterANumber: 'Enter a number to spell out.',
  notANumber: (text: string) => `“${text}” is not a number.`,
  notANumberDetail:
    'Use digits with an optional minus sign and decimal point, such as -1250.75. Commas, spaces and underscores between digits are ignored.',
  tooLarge: 'That number is too large to spell out.',
  tooLargeDetail: (digits: number) =>
    `Whole numbers of up to ${digits} digits are supported, which reaches the decillions.`,
  tooManyDecimals: (digits: number) => `Up to ${digits} decimal places can be spelled out.`,
  ordinalNeedsWhole: 'Only a whole number has an ordinal form.',
  ordinalNeedsWholeDetail: 'Ordinals count positions, such as first or twenty-third.',
  ordinalNotNegative: 'An ordinal cannot be negative.',
});
