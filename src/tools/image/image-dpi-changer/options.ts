import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  dpi: field.number(s.dpi, 300, {
    min: 1,
    max: 65535,
    step: 1,
    unit: s.dpiUnit,
    help: s.dpiHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
