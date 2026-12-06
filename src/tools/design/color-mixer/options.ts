import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const atLeast = (n: number) => (values: Record<string, unknown>) => Number(values.count) >= n;

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  space: field.select(
    s.space,
    {
      oklab: s.oklab,
      oklch: s.oklch,
      srgb: s.srgb,
      linear: s.linear,
      lab: s.lab,
      lch: s.lch,
    },
    'oklab',
    { help: s.spaceHelp },
  ),
  count: field.segmented(s.count, { '2': s.two, '3': s.three, '4': s.four }, '2'),
  color1: field.color(s.color1, '#e11d48'),
  weight1: field.slider(
    s.weight1,
    50,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.weightHelp },
  ),
  color2: field.color(s.color2, '#2563eb'),
  weight2: field.slider(s.weight2, 50, { min: 0, max: 100, step: 1, unit: '%' }),
  color3: field.color(s.color3, '#facc15', { when: atLeast(3) }),
  weight3: field.slider(
    s.weight3,
    50,
    { min: 0, max: 100, step: 1, unit: '%' },
    { when: atLeast(3) },
  ),
  color4: field.color(s.color4, '#16a34a', { when: atLeast(4) }),
  weight4: field.slider(
    s.weight4,
    50,
    { min: 0, max: 100, step: 1, unit: '%' },
    { when: atLeast(4) },
  ),
  steps: field.slider(s.steps, 7, { min: 2, max: 21, step: 1 }, { help: s.stepsHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
