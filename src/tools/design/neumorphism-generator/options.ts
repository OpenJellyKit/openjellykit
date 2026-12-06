import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  color: field.color(s.color, '#e0e5ec', { help: s.colorHelp }),
  shape: field.segmented(
    s.shape,
    { flat: s.flat, concave: s.concave, convex: s.convex, pressed: s.pressed },
    'flat',
  ),
  light: field.select(
    s.light,
    {
      'top-left': s.topLeft,
      'top-right': s.topRight,
      'bottom-right': s.bottomRight,
      'bottom-left': s.bottomLeft,
    },
    'top-left',
  ),
  distance: field.slider(s.distance, 12, { min: 1, max: 50, step: 1, unit: s.px }),
  blur: field.slider(s.blur, 24, { min: 0, max: 100, step: 1, unit: s.px }),
  intensity: field.slider(s.intensity, 15, { min: 5, max: 50, step: 1, unit: '%' }),
  size: field.slider(s.size, 200, { min: 60, max: 320, step: 4, unit: s.px }),
  radius: field.slider(s.radius, 32, { min: 0, max: 160, step: 1, unit: s.px }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
