import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.segmented(s.direction, { encode: s.encode, decode: s.decode }, 'encode'),
  capitals: field.segmented(
    s.capitals,
    { mark: s.markCapitals, ignore: s.ignoreCapitals },
    'mark',
    { help: s.capitalsHelp, when: (v) => v.direction === 'encode' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
