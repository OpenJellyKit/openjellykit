import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  alphabet: field.segmented(s.alphabet, { latin: s.latin, any: s.anyScript }, 'latin', {
    help: s.alphabetHelp,
  }),
  sort: field.segmented(s.sort, { count: s.byCount, letter: s.byLetter }, 'count'),
  bigrams: field.toggle(s.bigrams, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
