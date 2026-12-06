import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  look: field.select(
    s.look,
    {
      warm: s.warm,
      cool: s.cool,
      'teal-orange': s.tealOrange,
      faded: s.faded,
      bleach: s.bleach,
    },
    'teal-orange',
    { help: s.lookHelp },
  ),
  intensity: field.slider(
    s.intensity,
    100,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.intensityHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
