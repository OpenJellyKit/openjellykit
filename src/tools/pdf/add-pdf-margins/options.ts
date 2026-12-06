import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  unit: field.segmented(s.unit, { mm: s.mm, in: s.inches, pt: s.points }, 'mm'),
  top: field.number(s.top, 10, { min: 0, step: 1 }),
  right: field.number(s.right, 10, { min: 0, step: 1 }),
  bottom: field.number(s.bottom, 10, { min: 0, step: 1 }),
  left: field.number(s.left, 10, { min: 0, step: 1 }),
  mirror: field.toggle(s.mirror, false, { help: s.mirrorHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
