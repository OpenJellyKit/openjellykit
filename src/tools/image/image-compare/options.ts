import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.view, { slider: s.slider, side: s.side, diff: s.diff }, 'slider'),
  position: field.slider(
    s.position,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.positionHelp, when: (v) => v.view === 'slider' },
  ),
  tolerance: field.slider(
    s.tolerance,
    0,
    { min: 0, max: 50, step: 1, unit: s.percent },
    { help: s.toleranceHelp, when: (v) => v.view === 'diff' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
