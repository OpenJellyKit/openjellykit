import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  speed: field.slider(
    s.speed,
    0.85,
    { min: 0.5, max: 1, step: 0.01, unit: s.times },
    { help: s.speedHelp },
  ),
  size: field.slider(
    s.size,
    60,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.sizeHelp },
  ),
  mix: field.slider(s.mix, 35, { min: 0, max: 100, step: 1, unit: s.percent }, { help: s.mixHelp }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24 }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
