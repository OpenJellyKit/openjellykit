import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  base: field.number(s.base, 16, { min: 1, max: 1000, step: 1, unit: s.px, help: s.baseHelp }),
  ratio: field.select(
    s.ratio,
    {
      'minor-second': s.minorSecond,
      'major-second': s.majorSecond,
      'minor-third': s.minorThird,
      'major-third': s.majorThird,
      'perfect-fourth': s.perfectFourth,
      'augmented-fourth': s.augmentedFourth,
      'perfect-fifth': s.perfectFifth,
      golden: s.golden,
      custom: s.custom,
    },
    'major-third',
  ),
  customRatio: field.number(s.customRatio, 1.2, {
    min: 1.001,
    max: 4,
    step: 0.001,
    when: (values) => values.ratio === 'custom',
  }),
  above: field.number(s.above, 5, { min: 0, max: 12, step: 1 }),
  below: field.number(s.below, 2, { min: 0, max: 6, step: 1 }),
  unit: field.segmented(s.unit, { rem: s.rem, px: s.px }, 'rem'),
  root: field.number(s.root, 16, {
    min: 1,
    max: 1000,
    step: 1,
    unit: s.px,
    when: (values) => values.unit === 'rem',
  }),
  prefix: field.text(s.prefix, 'step', { mono: true, maxLength: 40, help: s.prefixHelp }),
  sample: field.text(s.sampleText, s.sampleDefault, { maxLength: 120 }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
