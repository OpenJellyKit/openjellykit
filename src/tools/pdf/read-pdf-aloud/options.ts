import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  rate: field.slider(s.rate, 1, { min: 0.5, max: 2, step: 0.1, unit: s.rateUnit }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
