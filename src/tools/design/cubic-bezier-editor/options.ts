import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const time = { min: 0, max: 1, step: 0.01 };
const progress = { min: -1, max: 2, step: 0.01 };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  x1: field.slider(s.x1, 0.65, time),
  y1: field.slider(s.y1, 0, progress),
  x2: field.slider(s.x2, 0.35, time),
  y2: field.slider(s.y2, 1, progress),
  duration: field.slider(s.duration, 800, { min: 100, max: 5000, step: 50, unit: s.ms }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
