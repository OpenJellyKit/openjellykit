import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.show, { source: s.source, rendered: s.rendered }, 'source'),
  ignoreWhitespace: field.toggle(s.ignoreWhitespace, false),
  gfm: field.toggle(s.gfm, true, { when: (values) => values.view === 'rendered' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
