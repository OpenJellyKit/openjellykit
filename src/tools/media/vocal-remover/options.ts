import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  strength: field.slider(
    s.strength,
    100,
    { min: 10, max: 100, step: 5, unit: '%' },
    { help: s.strengthHelp },
  ),
  keepBass: field.toggle(s.keepBass, true, { help: s.keepBassHelp }),
  bassHz: field.number(s.bassHz, 120, {
    min: 40,
    max: 400,
    step: 10,
    unit: s.hz,
    when: (v) => v.keepBass === true,
  }),
  output: field.segmented(s.output, { mono: s.mono, wide: s.wide }, 'mono', { help: s.outputHelp }),
  louder: field.toggle(s.louder, true, { help: s.louderHelp }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
