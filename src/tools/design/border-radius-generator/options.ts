import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const radius = { min: 0, max: 200, step: 1 };
const elliptical = { when: (values: Record<string, unknown>) => values.elliptical === true };
const box = { min: 80, max: 320, step: 4, unit: s.px };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  unit: field.segmented(s.unit, { px: s.pixels, '%': s.percent }, 'px', { help: s.unitHelp }),
  elliptical: field.toggle(s.elliptical, false, { help: s.ellipticalHelp }),
  tl: field.slider(s.topLeft, 24, radius),
  tr: field.slider(s.topRight, 24, radius),
  br: field.slider(s.bottomRight, 24, radius),
  bl: field.slider(s.bottomLeft, 24, radius),
  tlV: field.slider(s.topLeftV, 24, radius, elliptical),
  trV: field.slider(s.topRightV, 24, radius, elliptical),
  brV: field.slider(s.bottomRightV, 24, radius, elliptical),
  blV: field.slider(s.bottomLeftV, 24, radius, elliptical),
  width: field.slider(s.width, 240, box),
  height: field.slider(s.height, 160, box),
  fill: field.color(s.fill, '#0b7c78'),
  page: field.color(s.page, '#f1f5f9'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
