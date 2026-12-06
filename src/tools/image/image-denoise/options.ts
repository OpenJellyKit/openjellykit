import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  method: field.segmented(s.method, { median: s.median, bilateral: s.bilateral }, 'median'),
  radius: field.slider(
    s.radius,
    1,
    { min: 1, max: 5, step: 1, unit: s.px },
    { help: s.radiusHelp },
  ),
  blend: field.slider(
    s.strength,
    100,
    { min: 0, max: 100, step: 5, unit: s.percent },
    { help: s.medianStrengthHelp, when: (v) => v.method === 'median' },
  ),
  smoothing: field.slider(
    s.strength,
    25,
    { min: 1, max: 100, step: 1 },
    { help: s.bilateralStrengthHelp, when: (v) => v.method === 'bilateral' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
