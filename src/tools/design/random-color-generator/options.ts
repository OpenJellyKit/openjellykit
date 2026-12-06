import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  format: field.segmented(s.format, { hex: 'HEX', rgb: 'RGB', hsl: 'HSL', all: s.allThree }, 'hex'),
  hueFrom: field.slider(s.hueFrom, 0, { min: 0, max: 360, step: 1, unit: s.deg }),
  hueTo: field.slider(
    s.hueTo,
    360,
    { min: 0, max: 360, step: 1, unit: s.deg },
    { help: s.hueHelp },
  ),
  satMin: field.slider(s.satMin, 0, { min: 0, max: 100, step: 1, unit: '%' }),
  satMax: field.slider(s.satMax, 100, { min: 0, max: 100, step: 1, unit: '%' }),
  lightMin: field.slider(s.lightMin, 0, { min: 0, max: 100, step: 1, unit: '%' }),
  lightMax: field.slider(s.lightMax, 100, { min: 0, max: 100, step: 1, unit: '%' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
