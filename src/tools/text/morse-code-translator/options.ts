import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.segmented(s.direction, { encode: s.toMorse, decode: s.toText }, 'encode'),
  letterCase: field.segmented(s.letterCase, { upper: s.upper, lower: s.lower }, 'upper', {
    when: (v) => v.direction === 'decode',
  }),
  wpm: field.slider(s.speed, 20, { min: 5, max: 40, step: 1, unit: s.wpm }),
  frequency: field.slider(s.pitch, 600, { min: 300, max: 1000, step: 10, unit: s.hertz }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
