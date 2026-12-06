import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  size: field.number(s.size, 10, { min: 0.02, max: 2_000_000, step: 0.5, help: s.sizeHelp }),
  unit: field.segmented(s.unit, { mb: s.mb, kb: s.kb }, 'mb'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
