import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  indent: field.segmented(
    s.indent,
    { '2': s.twoSpaces, '4': s.fourSpaces, tab: s.tab, min: s.minify },
    '2',
  ),
  sortKeys: field.toggle(s.sortKeys, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
