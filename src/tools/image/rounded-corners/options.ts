import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  unit: field.segmented(s.unit, { percent: s.percent, pixels: s.pixels }, 'percent'),
  percent: field.slider(
    s.radius,
    10,
    { min: 0, max: 50, step: 1, unit: '%' },
    { help: s.percentHelp, when: (v) => v.unit === 'percent' },
  ),
  pixels: field.number(s.radius, 40, {
    min: 0,
    max: 8192,
    step: 1,
    unit: s.px,
    help: s.pixelsHelp,
    when: (v) => v.unit === 'pixels',
  }),
  format: field.segmented(s.format, { png: 'PNG', webp: s.webp }, 'png', { help: s.formatHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
