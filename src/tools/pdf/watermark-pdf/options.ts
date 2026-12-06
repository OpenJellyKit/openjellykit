import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  text: field.text(s.text, s.defaultText, { maxLength: 200, placeholder: s.textPlaceholder }),
  layout: field.segmented(s.layout, { single: s.single, tiled: s.tiled }, 'single'),
  position: field.select(
    s.position,
    {
      center: s.center,
      'top-left': s.topLeft,
      'top-center': s.topCenter,
      'top-right': s.topRight,
      'middle-left': s.middleLeft,
      'middle-right': s.middleRight,
      'bottom-left': s.bottomLeft,
      'bottom-center': s.bottomCenter,
      'bottom-right': s.bottomRight,
    },
    'center',
    { when: (values) => values.layout === 'single' },
  ),
  angle: field.slider(
    s.angle,
    45,
    { min: -90, max: 90, step: 5, unit: s.degree },
    { help: s.angleHelp },
  ),
  fontSize: field.slider(
    s.fontSize,
    64,
    { min: 8, max: 240, step: 2, unit: s.pt },
    { help: s.fontSizeHelp },
  ),
  opacity: field.slider(s.opacity, 25, { min: 5, max: 100, step: 5, unit: s.percent }),
  color: field.color(s.color, '#c62828'),
  bold: field.toggle(s.bold, true),
  gap: field.slider(
    s.gap,
    30,
    { min: 5, max: 150, step: 5, unit: s.mm },
    { when: (values) => values.layout === 'tiled' },
  ),
  margin: field.number(s.margin, 10, {
    min: 0,
    max: 80,
    step: 1,
    unit: s.mm,
    when: (values) => values.layout === 'single',
  }),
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
