import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const offset = { min: 0, max: 16, step: 1, unit: s.px };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  component: field.segmented(
    s.component,
    { button: s.button, card: s.card, input: s.input, tag: s.tag },
    'button',
  ),
  label: field.text(s.label, s.sampleLabel, { maxLength: 40 }),
  fill: field.color(s.fill, '#ffd60a'),
  ink: field.color(s.ink, '#111111'),
  autoText: field.toggle(s.autoText, true),
  textColor: field.color(s.textColor, '#111111', {
    when: (values) => values.autoText === false,
  }),
  borderWidth: field.slider(s.borderWidth, 3, { min: 1, max: 8, step: 1, unit: s.px }),
  shadowX: field.slider(s.shadowX, 6, offset),
  shadowY: field.slider(s.shadowY, 6, offset),
  radius: field.slider(s.radius, 0, { min: 0, max: 24, step: 1, unit: s.px }),
  motion: field.segmented(s.motion, { press: s.press, lift: s.lift, none: s.still }, 'lift', {
    when: (values) => values.component !== 'input',
  }),
  page: field.color(s.page, '#fffdf5'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
