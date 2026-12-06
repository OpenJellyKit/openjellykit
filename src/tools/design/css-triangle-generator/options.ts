import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;
const isTriangle = (values: Values) => values.make === 'triangle';
const isTooltip = (values: Values) => values.make === 'tooltip';
const size = { min: 2, max: 400, step: 1, unit: s.px };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  make: field.segmented(s.make, { triangle: s.triangle, tooltip: s.tooltip }, 'triangle'),
  technique: field.segmented(s.technique, { border: s.border, 'clip-path': s.clipPath }, 'border', {
    when: isTriangle,
    help: s.techniqueHelp,
  }),
  direction: field.select(
    s.direction,
    {
      up: s.up,
      down: s.down,
      left: s.left,
      right: s.right,
      'up-left': s.upLeft,
      'up-right': s.upRight,
      'down-left': s.downLeft,
      'down-right': s.downRight,
    },
    'up',
    { when: isTriangle },
  ),
  width: field.slider(s.width, 80, size, { when: isTriangle }),
  height: field.slider(s.height, 60, size, { when: isTriangle }),
  tip: field.text(s.tooltipText, s.sampleTip, { maxLength: 80, when: isTooltip }),
  side: field.segmented(
    s.side,
    { top: s.top, right: s.right, bottom: s.bottom, left: s.left },
    'bottom',
    { when: isTooltip },
  ),
  position: field.slider(
    s.position,
    50,
    { min: 10, max: 90, step: 1, unit: '%' },
    { when: isTooltip, help: s.positionHelp },
  ),
  arrowBase: field.slider(
    s.arrowBase,
    16,
    { min: 4, max: 64, step: 1, unit: s.px },
    {
      when: isTooltip,
    },
  ),
  arrowLength: field.slider(
    s.arrowLength,
    8,
    { min: 2, max: 48, step: 1, unit: s.px },
    {
      when: isTooltip,
    },
  ),
  radius: field.slider(
    s.radius,
    8,
    { min: 0, max: 24, step: 1, unit: s.px },
    {
      when: isTooltip,
    },
  ),
  color: field.color(s.color, '#1e293b'),
  background: field.color(s.background, '#f8fafc'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
