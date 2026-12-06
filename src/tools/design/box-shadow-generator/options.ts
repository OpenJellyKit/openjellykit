import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const from = (layer: number) => (values: Record<string, FieldValue>) =>
  Number(values.layers) >= layer;

const offset = { min: -100, max: 100, step: 1, unit: s.px };
const blur = { min: 0, max: 200, step: 1, unit: s.px };
const spread = { min: -100, max: 100, step: 1, unit: s.px };
const opacity = { min: 0, max: 100, step: 1, unit: '%' };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  layers: field.segmented(s.layers, { '1': s.one, '2': s.two, '3': s.three }, '2'),
  x1: field.slider(s.offsetX(1), 0, offset),
  y1: field.slider(s.offsetY(1), 12, offset),
  blur1: field.slider(s.blur(1), 32, blur),
  spread1: field.slider(s.spread(1), -6, spread),
  color1: field.color(s.color(1), '#0f172a'),
  opacity1: field.slider(s.opacity(1), 22, opacity),
  inset1: field.toggle(s.inset(1)),
  x2: field.slider(s.offsetX(2), 0, offset, { when: from(2) }),
  y2: field.slider(s.offsetY(2), 4, offset, { when: from(2) }),
  blur2: field.slider(s.blur(2), 8, blur, { when: from(2) }),
  spread2: field.slider(s.spread(2), -2, spread, { when: from(2) }),
  color2: field.color(s.color(2), '#0f172a', { when: from(2) }),
  opacity2: field.slider(s.opacity(2), 12, opacity, { when: from(2) }),
  inset2: field.toggle(s.inset(2), false, { when: from(2) }),
  x3: field.slider(s.offsetX(3), 0, offset, { when: from(3) }),
  y3: field.slider(s.offsetY(3), 1, offset, { when: from(3) }),
  blur3: field.slider(s.blur(3), 0, blur, { when: from(3) }),
  spread3: field.slider(s.spread(3), 1, spread, { when: from(3) }),
  color3: field.color(s.color(3), '#0f172a', { when: from(3) }),
  opacity3: field.slider(s.opacity(3), 8, opacity, { when: from(3) }),
  inset3: field.toggle(s.inset(3), false, { when: from(3) }),
  boxColor: field.color(s.boxColor, '#ffffff'),
  pageColor: field.color(s.pageColor, '#eef2f6'),
  radius: field.slider(s.radius, 16, { min: 0, max: 120, step: 1, unit: s.px }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
