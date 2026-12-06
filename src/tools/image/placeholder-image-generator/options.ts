import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** iOS Safari draws nothing on a canvas over 4096 × 4096, so no side may pass it. */
export const MAX_SIDE = 4096;

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  width: field.number(s.width, 1200, { min: 1, max: MAX_SIDE, step: 1, unit: s.px }),
  height: field.number(s.height, 630, { min: 1, max: MAX_SIDE, step: 1, unit: s.px }),
  label: field.text(s.label, '', {
    maxLength: 80,
    placeholder: s.labelPlaceholder,
    help: s.labelHelp,
  }),
  background: field.color(s.background, '#d4d9e0'),
  textColor: field.color(s.textColor, '#4a5361'),
  textSize: field.slider(s.textSize, 100, { min: 25, max: 200, step: 5, unit: '%' }),
  border: field.toggle(s.border, false, { help: s.borderHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
