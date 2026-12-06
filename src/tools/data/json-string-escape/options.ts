import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  direction: field.segmented(s.direction, { escape: s.escape, unescape: s.unescape }, 'escape'),
  quotes: field.toggle(s.quotes, true, { when: (v) => v.direction === 'escape' }),
  ascii: field.toggle(s.ascii, false, {
    help: s.asciiHelp,
    when: (v) => v.direction === 'escape',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
