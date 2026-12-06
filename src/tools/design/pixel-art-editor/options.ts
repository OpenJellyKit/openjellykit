import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const side = { min: 1, max: 128, step: 1, unit: s.px };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  width: field.number(s.width, 16, side),
  height: field.number(s.height, 16, side),
  mirror: field.segmented(
    s.mirror,
    { none: s.mirrorNone, x: s.mirrorX, y: s.mirrorY, both: s.mirrorBoth },
    'none',
  ),
  grid: field.toggle(s.grid, true),
  palette: field.segmented(s.palette, { basic: s.basic, earth: s.earth, greys: s.greys }, 'basic'),
  scale: field.slider(s.scale, 16, { min: 1, max: 64, step: 1 }, { help: s.scaleHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
