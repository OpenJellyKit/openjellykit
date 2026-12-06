import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  direction: field.segmented(s.direction, { 'to-px': s.toPx, 'from-px': s.fromPx }, 'to-px'),
  value: field.number(s.value, 50, { min: -100000, max: 100000, step: 1 }),
  unit: field.segmented(
    s.unit,
    { vw: code`vw`, vh: code`vh`, vmin: code`vmin`, vmax: code`vmax` },
    'vw',
    { when: (values) => values.direction === 'to-px' },
  ),
  width: field.number(s.width, 1440, { min: 1, max: 100000, step: 1, unit: s.px }),
  height: field.number(s.height, 900, { min: 1, max: 100000, step: 1, unit: s.px }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
