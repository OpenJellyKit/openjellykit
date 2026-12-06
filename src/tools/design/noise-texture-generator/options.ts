import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  width: field.number(s.width, 512, { min: 16, max: 2048, step: 1, unit: s.px }),
  height: field.number(s.height, 512, { min: 16, max: 2048, step: 1, unit: s.px }),
  grain: field.slider(s.grain, 1, { min: 1, max: 8, step: 1, unit: s.px }, { help: s.grainHelp }),
  opacity: field.slider(s.opacity, 30, { min: 1, max: 100, step: 1, unit: '%' }),
  mode: field.segmented(s.mode, { mono: s.mono, color: s.color, tint: s.tint }, 'mono'),
  tint: field.color(s.tintColor, '#1f2937', { when: (values) => values.mode === 'tint' }),
  transparent: field.toggle(s.transparent, false),
  background: field.color(s.background, '#e8e2d6', {
    when: (values) => values.transparent !== true,
  }),
  seed: field.number(s.seed, 1, { min: 0, max: 99999, step: 1, help: s.seedHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
