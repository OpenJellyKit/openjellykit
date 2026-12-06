import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  base: field.number(s.base, 4, { min: 0.5, max: 1000, step: 1, unit: s.px, help: s.baseHelp }),
  method: field.select(
    s.method,
    { linear: s.linear, progressive: s.progressive, geometric: s.geometric },
    'progressive',
  ),
  ratio: field.number(s.ratio, 1.5, {
    min: 1.05,
    max: 4,
    step: 0.05,
    when: (values) => values.method === 'geometric',
  }),
  count: field.number(s.count, 10, { min: 1, max: 24, step: 1 }),
  roundPx: field.toggle(s.roundPx, true, { when: (values) => values.method === 'geometric' }),
  includeZero: field.toggle(s.includeZero, false),
  naming: field.segmented(s.naming, { index: s.byIndex, pixels: s.byPixels }, 'index'),
  unit: field.segmented(s.unit, { rem: s.rem, px: s.px }, 'rem'),
  root: field.number(s.root, 16, {
    min: 1,
    max: 1000,
    step: 1,
    unit: s.px,
    when: (values) => values.unit === 'rem',
  }),
  prefix: field.text(s.prefix, 'space', { mono: true, maxLength: 40, help: s.prefixHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
