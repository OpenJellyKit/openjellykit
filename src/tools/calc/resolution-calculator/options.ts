import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  width: field.number(s.width, 3840, { min: 0, step: 1, unit: s.pixelsUnit }),
  height: field.number(s.height, 2160, { min: 0, step: 1, unit: s.pixelsUnit }),
  diagonal: field.number(s.diagonal, 27, { min: 0, step: 0.1, help: s.diagonalHelp }),
  unit: field.segmented(s.unit, { in: s.inches, cm: s.centimetres }, 'in'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
