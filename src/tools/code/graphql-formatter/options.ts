import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  indent: field.segmented(
    s.indent,
    { '2': s.n2Spaces, '4': s.n4Spaces, tab: s.tabs, compact: s.compact },
    '2',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
