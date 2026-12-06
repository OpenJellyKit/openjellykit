import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  tuning: field.select(
    s.tuning,
    {
      chromatic: s.chromatic,
      'guitar-standard': s.guitarStandard,
      'guitar-half-down': s.guitarHalfDown,
      'guitar-drop-d': s.guitarDropD,
      'guitar-dadgad': s.guitarDadgad,
      'guitar-open-g': s.guitarOpenG,
      'bass-standard': s.bassStandard,
      'bass-drop-d': s.bassDropD,
      'ukulele-standard': s.ukuleleStandard,
      'ukulele-low-g': s.ukuleleLowG,
    },
    'guitar-standard',
  ),
  a4: field.number(s.a4, 440, { min: 415, max: 466, step: 1, unit: s.hertz, help: s.a4Help }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type TuningId = Options['tuning'];
