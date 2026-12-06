import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.remove, { edges: s.fromEdges, global: s.everywhere }, 'edges', {
    help: s.removeHelp,
  }),
  pick: field.segmented(s.background, { auto: s.detect, custom: s.choose }, 'auto'),
  color: field.color(s.color, '#ffffff', { when: (v) => v.pick === 'custom' }),
  tolerance: field.slider(
    s.tolerance,
    10,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.toleranceHelp },
  ),
  softness: field.slider(
    s.softness,
    10,
    { min: 0, max: 100, step: 1, unit: '%' },
    { help: s.softnessHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
