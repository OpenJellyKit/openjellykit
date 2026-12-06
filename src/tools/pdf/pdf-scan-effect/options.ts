import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  color: field.segmented(s.color, { gray: s.gray, color: s.keepColor }, 'gray'),
  tilt: field.segmented(
    s.tilt,
    { none: s.tiltNone, slight: s.tiltSlight, strong: s.tiltStrong },
    'slight',
  ),
  noise: field.slider(s.noise, 35, { min: 0, max: 100, step: 5, unit: '%' }),
  blur: field.slider(s.blur, 30, { min: 0, max: 100, step: 5, unit: '%' }),
  dpi: field.segmented(s.resolution, { '100': s.dpi100, '150': s.dpi150, '200': s.dpi200 }, '150', {
    help: s.resolutionHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
