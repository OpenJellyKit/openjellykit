import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** Only the custom target: the measurement itself has no options, so changing these costs nothing. */
export const fields = {
  target: field.number(s.customTarget, -14, { min: -40, max: -5, step: 0.5, unit: s.lufs }),
  ceiling: field.number(s.customCeiling, -1, { min: -10, max: 0, step: 0.1, unit: s.dbtp }),
  tolerance: field.number(s.customTolerance, 1, { min: 0.1, max: 5, step: 0.1, unit: s.lu }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
