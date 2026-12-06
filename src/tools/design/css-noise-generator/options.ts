import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  type: field.segmented(
    s.noiseType,
    { fractalNoise: s.fractal, turbulence: s.turbulence },
    'fractalNoise',
  ),
  frequency: field.slider(
    s.frequency,
    0.8,
    { min: 0.05, max: 2, step: 0.05 },
    { help: s.frequencyHelp },
  ),
  octaves: field.slider(s.octaves, 3, { min: 1, max: 6, step: 1 }),
  opacity: field.slider(s.opacity, 35, { min: 1, max: 100, step: 1, unit: '%' }),
  monochrome: field.toggle(s.monochrome, true),
  tile: field.slider(s.tile, 200, { min: 32, max: 512, step: 1, unit: s.px }),
  seed: field.number(s.seed, 1, { min: 0, max: 99999, step: 1, help: s.seedHelp }),
  color: field.color(s.color, '#d9c9a8'),
  blend: field.select(
    s.blend,
    { normal: s.normal, multiply: s.multiply, overlay: s.overlay, 'soft-light': s.softLight },
    'overlay',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
