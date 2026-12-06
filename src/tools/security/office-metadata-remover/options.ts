import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  anonymise: field.toggle(s.anonymise, true, { help: s.anonymiseHelp }),
  keepTitle: field.toggle(s.keepTitle, false, { help: s.keepTitleHelp }),
  keepDates: field.toggle(s.keepDates, false, { help: s.keepDatesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
