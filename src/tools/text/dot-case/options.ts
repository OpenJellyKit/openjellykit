import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  separator: field.segmented(
    s.separator,
    { dot: s.dot, slash: s.slash, backslash: s.backslash },
    'dot',
  ),
  letters: field.segmented(s.letters, { lower: s.lower, keep: s.keep, upper: s.upper }, 'lower'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
