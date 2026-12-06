import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  method: field.select(
    s.method,
    { 'floyd-steinberg': s.floydSteinberg, atkinson: s.atkinson, ordered: s.ordered },
    'floyd-steinberg',
  ),
  palette: field.select(
    s.palette,
    {
      mono: s.mono,
      gray4: s.gray4,
      green4: s.green4,
      rgb8: s.rgb8,
      adaptive: s.adaptive,
      custom: s.custom,
    },
    'mono',
  ),
  colors: field.slider(
    s.colors,
    8,
    { min: 2, max: 32, step: 1 },
    { when: (v) => v.palette === 'adaptive' },
  ),
  custom: field.text(s.customColors, '#1b1b3a #6d2e46 #d5b9b2 #f4ecd6', {
    mono: true,
    maxLength: 400,
    help: s.customHelp,
    when: (v) => v.palette === 'custom',
  }),
  pixelSize: field.slider(
    s.pixelSize,
    1,
    { min: 1, max: 8, step: 1, unit: s.px },
    { help: s.pixelSizeHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
