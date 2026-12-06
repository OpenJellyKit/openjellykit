import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  value: field.number(s.value, 13, { min: -100000, max: 100000, step: 1, unit: s.px }),
  grid: field.number(s.grid, 8, { min: 0.5, max: 1000, step: 1, unit: s.px, help: s.gridHelp }),
  nearby: field.number(s.nearby, 3, { min: 1, max: 12, step: 1 }),
  list: field.text(s.list, '', {
    multiline: true,
    mono: true,
    maxLength: 4000,
    placeholder: s.listPlaceholder,
    help: s.listHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
