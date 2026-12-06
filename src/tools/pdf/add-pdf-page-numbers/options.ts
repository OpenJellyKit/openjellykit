import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  template: field.text(s.template, '{n}', {
    maxLength: 120,
    placeholder: s.templatePlaceholder,
    help: s.templateHelp,
  }),
  position: field.select(
    s.position,
    {
      'bottom-center': s.bottomCenter,
      'bottom-right': s.bottomRight,
      'bottom-left': s.bottomLeft,
      'top-center': s.topCenter,
      'top-right': s.topRight,
      'top-left': s.topLeft,
    },
    'bottom-center',
  ),
  style: field.segmented(
    s.style,
    { arabic: s.arabic, 'roman-lower': s.romanLower, 'roman-upper': s.romanUpper },
    'arabic',
  ),
  start: field.number(s.start, 1, { min: 0, max: 99_999, step: 1 }),
  select: field.segmented(s.select, { all: s.all, 'skip-first': s.skipFirst, list: s.list }, 'all'),
  pages: field.text(s.pageList, '2-', {
    mono: true,
    maxLength: 2000,
    placeholder: '3-20',
    help: s.pageListHelp,
    when: (values) => values.select === 'list',
  }),
  size: field.number(s.size, 11, { min: 6, max: 72, step: 1, unit: s.pt }),
  font: field.segmented(s.font, { sans: s.sans, serif: s.serif, mono: s.mono }, 'sans'),
  color: field.color(s.color, '#000000'),
  margin: field.number(s.margin, 12, { min: 0, max: 100, step: 1, unit: s.mm }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
