import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  stripMarks: field.toggle(s.stripMarks, true),
  unflip: field.toggle(s.unflip, false, { help: s.unflipHelp }),
  normalizeAll: field.toggle(s.normalizeAll, false, { help: s.normalizeAllHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
