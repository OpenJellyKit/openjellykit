import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so preset routes can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { keep: s.keep, remove: s.remove }, 'keep'),
  select: field.segmented(
    s.select,
    { list: s.typedList, odd: s.odd, even: s.even, all: s.all },
    'list',
  ),
  pages: field.text(s.pageList, '1', {
    mono: true,
    maxLength: 2000,
    placeholder: '1-3, 7, 10-',
    help: s.pageListHelp,
    when: (values) => values.select === 'list',
  }),
  reverse: field.toggle(s.reverse, false, { help: s.reverseHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
