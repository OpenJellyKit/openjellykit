import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  minutes: field.number(s.minutes, 5, { min: 0, max: 1440, step: 1 }),
  seconds: field.number(s.seconds, 0, { min: 0, max: 59, step: 1 }),
  sound: field.toggle(s.sound, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
