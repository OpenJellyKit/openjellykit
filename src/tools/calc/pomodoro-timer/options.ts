import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  focus: field.number(s.focus, 25, { min: 1, max: 180, step: 1, unit: s.minutes }),
  short: field.number(s.shortBreak, 5, { min: 1, max: 180, step: 1, unit: s.minutes }),
  long: field.number(s.longBreak, 15, { min: 1, max: 180, step: 1, unit: s.minutes }),
  every: field.number(s.every, 4, { min: 1, max: 12, step: 1, unit: s.everyUnit }),
  sound: field.toggle(s.sound, true),
  auto: field.toggle(s.auto, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
