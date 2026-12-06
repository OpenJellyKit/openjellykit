import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  markSpaces: field.toggle(s.markSpaces, false, { help: s.markSpacesHelp }),
  normalizeSpaces: field.toggle(s.normalizeSpaces, true, { help: s.normalizeSpacesHelp }),
  trimTrailing: field.toggle(s.trimTrailing, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
