import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_PLAYS = 50;
export const MAX_BOUNCES = 20;

export const fields = {
  mode: field.segmented(s.mode, { repeat: s.repeat, boomerang: s.boomerang }, 'repeat', {
    help: s.modeHelp,
  }),
  plays: field.slider(
    s.plays,
    3,
    { min: 2, max: MAX_PLAYS, step: 1 },
    { help: s.playsHelp, when: (values) => values.mode !== 'boomerang' },
  ),
  bounces: field.slider(
    s.bounces,
    2,
    { min: 1, max: MAX_BOUNCES, step: 1 },
    { help: s.bouncesHelp, when: (values) => values.mode === 'boomerang' },
  ),
  start: field.text(s.start, '0:00', { mono: true, placeholder: '0:00', inputMode: 'decimal' }),
  end: field.text(s.end, '', {
    mono: true,
    placeholder: s.endPlaceholder,
    inputMode: 'decimal',
    help: s.timeHelp,
  }),
  cut: field.segmented(s.cut, { fast: s.fast, exact: s.exact }, 'fast', {
    help: s.cutHelp,
    when: (values) => values.mode !== 'boomerang',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
