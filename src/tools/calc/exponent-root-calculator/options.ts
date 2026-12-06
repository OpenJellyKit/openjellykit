import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_INDEX = 1000;

const inMode = (mode: string) => ({
  when: (values: Record<string, FieldValue>) => values.mode === mode,
});

export const fields = {
  mode: field.segmented(
    s.mode,
    { power: s.power, sqrt: s.sqrt, cbrt: s.cbrt, nth: s.nth },
    'power',
  ),
  x: field.number(s.x, 2),
  exponent: field.text(s.exponent, '10', {
    mono: true,
    maxLength: 60,
    help: s.exponentHelp,
    ...inMode('power'),
  }),
  index: field.number(s.index, 4, {
    min: 1,
    max: MAX_INDEX,
    step: 1,
    help: s.indexHelp,
    ...inMode('nth'),
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
