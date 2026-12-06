import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  layout: field.segmented(
    s.layout,
    { horizontal: s.horizontal, vertical: s.vertical, grid: s.grid },
    'grid',
  ),
  columns: field.number(s.columns, 2, {
    min: 1,
    max: 20,
    step: 1,
    when: (v) => v.layout === 'grid',
  }),
  match: field.select(
    s.match,
    { none: s.matchNone, smallest: s.matchSmallest, largest: s.matchLargest },
    'none',
    { help: s.matchHelp },
  ),
  alignY: field.segmented(s.alignY, { top: s.top, middle: s.middle, bottom: s.bottom }, 'middle', {
    when: (v) => v.layout !== 'vertical',
  }),
  alignX: field.segmented(s.alignX, { left: s.left, center: s.center, right: s.right }, 'center', {
    when: (v) => v.layout !== 'horizontal',
  }),
  spacing: field.number(s.spacing, 0, { min: 0, max: 1000, step: 1, unit: s.px }),
  padding: field.number(s.padding, 0, { min: 0, max: 1000, step: 1, unit: s.px }),
  format: field.segmented(s.format, { png: 'PNG', jpeg: 'JPEG', webp: s.webp }, 'png'),
  quality: field.slider(
    s.quality,
    90,
    { min: 1, max: 100, step: 1, unit: '%' },
    { when: (v) => v.format !== 'png' },
  ),
  transparent: field.toggle(s.transparent, false, { when: (v) => v.format !== 'jpeg' }),
  background: field.color(s.background, '#ffffff', {
    when: (v) => v.format === 'jpeg' || !v.transparent,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
