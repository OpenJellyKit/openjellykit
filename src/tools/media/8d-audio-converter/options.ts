import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  period: field.slider(
    s.period,
    8,
    { min: 2, max: 30, step: 0.5, unit: s.secondsUnit },
    { help: s.periodHelp },
  ),
  direction: field.segmented(
    s.direction,
    { clockwise: s.clockwise, counterclockwise: s.counterclockwise },
    'clockwise',
  ),
  room: field.slider(
    s.room,
    30,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.roomHelp },
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24 }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
