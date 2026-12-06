import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  kelvin: field.number(s.kelvin, 6500, { min: 1000, max: 40000, step: 100, unit: s.kelvinUnit }),
  locus: field.segmented(s.locus, { planck: s.planck, daylight: s.daylight }, 'planck', {
    help: s.locusHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
