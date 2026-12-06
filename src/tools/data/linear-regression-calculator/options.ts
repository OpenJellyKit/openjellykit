import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  data: field.text(s.data, s.sampleData, {
    multiline: true,
    mono: true,
    // A browser cuts a paste at this length without a word, so it must hold 10,001 lines of two
    // full-precision doubles: then a longer paste is refused for its point count, never cut.
    maxLength: 1_000_000,
    placeholder: s.dataPlaceholder,
    help: s.dataHelp,
  }),
  degree: field.select(
    s.degree,
    {
      '1': s.linear,
      '2': s.quadratic,
      '3': s.cubic,
      '4': s.quartic,
      '5': s.quintic,
      '6': s.sextic,
    },
    '1',
  ),
  predictAt: field.text(s.predictAt, '', {
    mono: true,
    inputMode: 'decimal',
    placeholder: s.predictPlaceholder,
    help: s.predictHelp,
  }),
} satisfies Fields;

export type RegressionInputs = FieldValues<typeof fields>;
