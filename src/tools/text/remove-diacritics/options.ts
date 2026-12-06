import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  plainLetters: field.toggle(s.plainLetters, true, { help: s.plainLettersHelp }),
  vowelMarks: field.toggle(s.vowelMarks, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
