import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  from: field.color(s.from, '#d62828'),
  to: field.color(s.to, '#1d5fd6'),
  mode: field.segmented(s.mode, { shade: s.shade, hue: s.hue, solid: s.solid }, 'shade', {
    help: s.modeHelp,
  }),
  tolerance: field.slider(
    s.tolerance,
    25,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.toleranceHelp },
  ),
  softness: field.slider(
    s.softness,
    15,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.softnessHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
