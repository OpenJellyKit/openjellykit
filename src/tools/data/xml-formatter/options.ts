import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { pretty: s.pretty, minify: s.minify }, 'pretty'),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, tab: s.tab }, '2', {
    when: (values) => values.mode === 'pretty',
  }),
  keepComments: field.toggle(s.keepComments, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
