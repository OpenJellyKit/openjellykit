import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  seed: field.number(s.seed, 12, { min: 1, max: 999_999, step: 1, help: s.seedHelp }),
  points: field.slider(s.points, 6, { min: 3, max: 16, step: 1 }, { help: s.pointsHelp }),
  randomness: field.slider(
    s.randomness,
    40,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.randomnessHelp },
  ),
  smoothness: field.slider(
    s.smoothness,
    100,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.smoothnessHelp },
  ),
  size: field.number(s.size, 480, { min: 64, max: 2048, step: 8, unit: s.px }),
  style: field.segmented(
    s.style,
    { fill: s.fill, gradient: s.gradient, outline: s.outline },
    'gradient',
  ),
  color: field.color(s.color, '#7c3aed'),
  color2: field.color(s.color2, '#0b7c78', { when: (values) => values.style === 'gradient' }),
  strokeWidth: field.slider(
    s.strokeWidth,
    6,
    { min: 1, max: 40, step: 1, unit: s.px },
    { when: (values) => values.style === 'outline' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
