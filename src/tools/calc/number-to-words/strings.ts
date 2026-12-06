import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/number-to-words', {
  number: 'Number',
  numberHelp: 'Digits, with an optional minus sign and decimal point. Commas are ignored.',
  form: 'Form',
  cardinal: 'Cardinal (one, two)',
  ordinal: 'Ordinal (first, second)',
  style: 'Style',
  american: 'American',
  british: 'British (with “and”)',
  letterCase: 'Letter case',
  lower: 'lower case',
  sentence: 'Sentence case',
  upper: 'UPPER CASE',
  inWords: 'In words',
  spelledOut: 'Spelled out',
  wordCount: 'Words',
  decimalsNote:
    'Decimals are read digit by digit after “point”, as they are spoken: 3.14 is “three point one four”.',
});
