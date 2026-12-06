import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  sensitivity: field.slider(
    s.sensitivity,
    60,
    { min: 1, max: 100, step: 1 },
    { help: s.sensitivityHelp },
  ),
  ink: field.segmented(
    s.ink,
    { original: s.original, black: s.black, blue: s.blue, custom: s.custom },
    'original',
  ),
  color: field.color(s.color, '#1b2a80', { when: (values) => values.ink === 'custom' }),
  despeckle: field.toggle(s.despeckle, true, { help: s.despeckleHelp }),
  trim: field.toggle(s.trim, true),
  padding: field.number(s.padding, 16, {
    min: 0,
    max: 200,
    step: 1,
    unit: s.px,
    when: (values) => values.trim === true,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
