import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  gain: field.slider(
    s.gain,
    6,
    { min: -20, max: 20, step: 0.5, unit: s.decibels },
    { help: s.gainHelp },
  ),
  guard: field.toggle(s.guard, true, { help: s.guardHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
