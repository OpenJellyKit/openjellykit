import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  compare: field.segmented(s.compare, { letters: s.lettersOnly, exact: s.everything }, 'letters', {
    help: s.compareHelp,
  }),
  foldAccents: field.toggle(s.foldAccents, true, {
    help: s.foldAccentsHelp,
    when: (v) => v.compare === 'letters',
  }),
  perLine: field.toggle(s.eachLine, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
