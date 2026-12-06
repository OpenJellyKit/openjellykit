import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  angle: field.segmented(s.angle, { '90': s.right, '180': s.half, '270': s.left }, '90'),
  select: field.segmented(s.select, { all: s.all, list: s.list, odd: s.odd, even: s.even }, 'all'),
  pages: field.text(s.pageList, '1', {
    mono: true,
    maxLength: 2000,
    placeholder: '1, 4-6',
    help: s.pageListHelp,
    when: (values) => values.select === 'list',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
