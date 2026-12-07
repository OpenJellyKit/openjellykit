import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { color: s.modeColor, bw: s.modeBw, gray: s.modeGray }, 'color'),
  colors: field.slider(
    s.colors,
    6,
    { min: 2, max: 16, step: 1 },
    { help: s.colorsHelp, when: (values) => values.mode === 'color' },
  ),
  shades: field.slider(
    s.shades,
    4,
    { min: 2, max: 8, step: 1 },
    { help: s.shadesHelp, when: (values) => values.mode === 'gray' },
  ),
  threshold: field.slider(
    s.threshold,
    128,
    { min: 1, max: 254, step: 1 },
    { help: s.thresholdHelp, when: (values) => values.mode === 'bw' },
  ),
  invert: field.toggle(s.invert, false, {
    help: s.invertHelp,
    when: (values) => values.mode === 'bw',
  }),
  smoothing: field.slider(
    s.smoothing,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.smoothingHelp },
  ),
  detail: field.slider(
    s.detail,
    75,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.detailHelp },
  ),
  speckle: field.slider(
    s.speckle,
    8,
    { min: 0, max: 100, step: 1, unit: s.px },
    { help: s.speckleHelp },
  ),
  clean: field.toggle(s.clean, false, {
    help: s.cleanHelp,
    when: (values) => values.mode !== 'bw',
  }),
  removeBackground: field.toggle(s.removeBackground, false, {
    help: s.removeBackgroundHelp,
    when: (values) => values.mode !== 'bw',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
