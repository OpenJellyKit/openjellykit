import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const percent = { min: 0, max: 100, step: 1, unit: '%' };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  blur: field.slider(s.blur, 12, { min: 0, max: 40, step: 1, unit: s.px }),
  saturate: field.slider(s.saturate, 160, { min: 100, max: 200, step: 5, unit: '%' }),
  tint: field.color(s.tint, '#ffffff'),
  opacity: field.slider(s.opacity, 20, percent),
  border: field.toggle(s.border, true),
  borderOpacity: field.slider(s.borderOpacity, 35, percent, {
    when: (values) => values.border === true,
  }),
  radius: field.slider(s.radius, 16, { min: 0, max: 48, step: 1, unit: s.px }),
  shadow: field.slider(s.shadow, 15, { min: 0, max: 50, step: 1, unit: '%' }),
  backdrop1: field.color(s.backdrop1, '#7c3aed'),
  backdrop2: field.color(s.backdrop2, '#0b7c78'),
  backdrop3: field.color(s.backdrop3, '#f59e0b'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
