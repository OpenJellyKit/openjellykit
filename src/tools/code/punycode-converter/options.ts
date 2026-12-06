import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.segmented(
    s.direction,
    { 'to-ascii': s.toPunycode, 'to-unicode': s.toUnicode },
    'to-ascii',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
