import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  slides: field.text(s.slides, '', {
    placeholder: s.slidesPlaceholder,
    help: s.slidesHelp,
    maxLength: 200,
  }),
  hidden: field.toggle(s.hidden, false, { help: s.hiddenHelp }),
  notes: field.select(s.notes, { none: s.notesNone, after: s.notesAfter, end: s.notesEnd }, 'none'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
