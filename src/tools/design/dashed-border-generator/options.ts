import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  color: field.color(s.color, '#0b7c78'),
  width: field.slider(s.width, 3, { min: 1, max: 24, step: 1, unit: s.px }),
  dash: field.slider(s.dash, 14, { min: 0, max: 120, step: 1, unit: s.px }, { help: s.dashHelp }),
  gap: field.slider(s.gap, 8, { min: 0, max: 120, step: 1, unit: s.px }),
  radius: field.slider(s.radius, 12, { min: 0, max: 120, step: 1, unit: s.px }),
  cap: field.segmented(s.cap, { butt: s.butt, round: s.round, square: s.square }, 'butt', {
    help: s.capHelp,
  }),
  animate: field.toggle(s.animate, false),
  duration: field.slider(
    s.duration,
    1,
    { min: 0.1, max: 10, step: 0.1, unit: s.seconds },
    { help: s.durationHelp, when: (values) => values.animate === true },
  ),
  reverse: field.toggle(s.reverse, false, { when: (values) => values.animate === true }),
  boxWidth: field.number(s.boxWidth, 320, { min: 40, max: 1200, step: 10, unit: s.px }),
  boxHeight: field.number(s.boxHeight, 200, { min: 40, max: 800, step: 10, unit: s.px }),
  page: field.color(s.page, '#ffffff'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
