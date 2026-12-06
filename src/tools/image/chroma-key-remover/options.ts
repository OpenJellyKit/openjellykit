import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  screen: field.segmented(s.screen, { green: s.green, blue: s.blue, custom: s.custom }, 'green'),
  color: field.color(s.keyColor, '#00b140', {
    help: s.keyColorHelp,
    when: (v) => v.screen === 'custom',
  }),
  tolerance: field.slider(
    s.tolerance,
    40,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.toleranceHelp },
  ),
  softness: field.slider(
    s.softness,
    20,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.softnessHelp },
  ),
  spill: field.slider(s.spill, 50, { min: 0, max: 100, step: 1, unit: '%' }, { help: s.spillHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
