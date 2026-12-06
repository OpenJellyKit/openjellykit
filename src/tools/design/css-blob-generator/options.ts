import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  seed: field.number(s.seed, 7, { min: 1, max: 999_999, step: 1, help: s.seedHelp }),
  wobble: field.slider(
    s.wobble,
    25,
    { min: 0, max: 45, step: 1, unit: '%' },
    { help: s.wobbleHelp },
  ),
  size: field.slider(s.size, 280, { min: 80, max: 480, step: 4, unit: s.px }),
  color: field.color(s.color, '#7c3aed'),
  gradient: field.toggle(s.gradient, true),
  color2: field.color(s.color2, '#0b7c78', { when: (values) => values.gradient === true }),
  animate: field.toggle(s.animate, false),
  duration: field.slider(
    s.duration,
    8,
    { min: 2, max: 30, step: 1, unit: s.seconds },
    { when: (values) => values.animate === true },
  ),
  page: field.color(s.page, '#faf5ff'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
