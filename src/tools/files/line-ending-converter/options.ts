import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  target: field.segmented(s.target, { lf: s.lf, crlf: s.crlf, cr: s.cr }, 'lf'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
