import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { manual: s.manual, auto: s.auto }, 'manual'),
  cutoff: field.slider(
    s.cutoff,
    128,
    { min: 0, max: 255, step: 1 },
    { help: s.cutoffHelp, when: (values) => values.mode === 'manual' },
  ),
  dither: field.select(
    s.dither,
    { none: s.ditherNone, diffusion: s.ditherDiffusion, ordered: s.ditherOrdered },
    'none',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
