import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  width: field.number(s.width, 1440, { min: 100, max: 3840, step: 10, unit: s.px }),
  height: field.number(s.height, 320, { min: 20, max: 1200, step: 10, unit: s.px }),
  layers: field.slider(s.layers, 3, { min: 1, max: 6, step: 1 }, { help: s.layersHelp }),
  amplitude: field.slider(
    s.amplitude,
    30,
    { min: 0, max: 90, step: 1, unit: '%' },
    { help: s.amplitudeHelp },
  ),
  frequency: field.slider(
    s.frequency,
    2,
    { min: 0.5, max: 12, step: 0.5, unit: s.waves },
    { help: s.frequencyHelp },
  ),
  shape: field.segmented(s.shape, { smooth: s.smooth, peaks: s.peaks, steps: s.steps }, 'smooth'),
  edge: field.segmented(s.edge, { bottom: s.bottom, top: s.top }, 'bottom'),
  seed: field.number(s.seed, 1, { min: 1, max: 999_999, step: 1, help: s.seedHelp }),
  front: field.color(s.front, '#0b7c78'),
  back: field.color(s.back, '#a7e3dc'),
  fillBackground: field.toggle(s.fillBackground, false),
  background: field.color(s.background, '#ffffff', {
    when: (values) => values.fillBackground === true,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
