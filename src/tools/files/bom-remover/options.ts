import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { remove: s.remove, add: s.add }, 'remove'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
