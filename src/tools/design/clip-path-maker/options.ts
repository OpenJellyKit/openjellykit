import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const isShape = (shape: string) => (values: Values) => values.shape === shape;
const isRound = (values: Values) => values.shape === 'circle' || values.shape === 'ellipse';
const percent = { min: 0, max: 100, step: 1, unit: '%' };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  shape: field.segmented(
    s.shape,
    { polygon: s.polygon, circle: s.circle, ellipse: s.ellipse, inset: s.inset },
    'polygon',
  ),
  preset: field.select(
    s.preset,
    {
      triangle: s.triangle,
      rhombus: s.rhombus,
      trapezoid: s.trapezoid,
      parallelogram: s.parallelogram,
      pentagon: s.pentagon,
      hexagon: s.hexagon,
      octagon: s.octagon,
      star: s.star,
      cross: s.cross,
      arrow: s.arrow,
      chevron: s.chevron,
      bubble: s.bubble,
      custom: s.custom,
    },
    'hexagon',
    { when: isShape('polygon') },
  ),
  points: field.text(s.points, '50% 0%, 100% 40%, 80% 100%, 20% 100%, 0% 40%', {
    multiline: true,
    mono: true,
    maxLength: 2000,
    help: s.pointsHelp,
    when: (values) => values.shape === 'polygon' && values.preset === 'custom',
  }),
  radius: field.slider(s.radius, 50, percent, { when: isShape('circle') }),
  radiusX: field.slider(s.radiusX, 50, percent, { when: isShape('ellipse') }),
  radiusY: field.slider(s.radiusY, 35, percent, { when: isShape('ellipse') }),
  centerX: field.slider(s.centerX, 50, percent, { when: isRound }),
  centerY: field.slider(s.centerY, 50, percent, { when: isRound }),
  top: field.slider(s.top, 10, percent, { when: isShape('inset') }),
  right: field.slider(s.right, 10, percent, { when: isShape('inset') }),
  bottom: field.slider(s.bottom, 10, percent, { when: isShape('inset') }),
  left: field.slider(s.left, 10, percent, { when: isShape('inset') }),
  round: field.slider(
    s.round,
    24,
    { min: 0, max: 400, step: 1, unit: s.px },
    { when: isShape('inset'), help: s.roundHelp },
  ),
  outside: field.segmented(s.outside, { dimmed: s.dimmed, removed: s.removed }, 'dimmed'),
  guides: field.toggle(s.guides, true, { help: s.exportHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
