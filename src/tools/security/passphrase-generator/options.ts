import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MIN_WORDS = 3;
export const MAX_WORDS = 12;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  words: field.slider(s.words, 6, { min: MIN_WORDS, max: MAX_WORDS, step: 1, unit: s.wordsUnit }),
  separator: field.select(
    s.separator,
    { hyphen: s.hyphen, space: s.space, period: s.period, underscore: s.underscore, none: s.none },
    'hyphen',
  ),
  capitalization: field.segmented(
    s.capitalization,
    { lower: s.lower, title: s.title, upper: s.upper },
    'lower',
  ),
  digit: field.toggle(s.addDigit, false, { help: s.addDigitHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
