import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { MAX_INPUT } from './logic';
import { s } from './strings';

const unless = (solve: string) => ({
  when: (values: Record<string, FieldValue>) => values.solve !== solve,
});

export const fields = {
  solve: field.segmented(
    s.solve,
    { speed: s.solveSpeed, distance: s.solveDistance, time: s.solveTime },
    'speed',
  ),
  distance: field.number(s.distance, 150, { min: 0, max: MAX_INPUT, ...unless('distance') }),
  distanceUnit: field.select(
    s.distanceUnit,
    { km: s.km, m: s.m, mi: s.mi, nmi: s.nmi, ft: s.ft, yd: s.yd },
    'km',
  ),
  time: field.text(s.time, '1:45:00', {
    placeholder: s.timePlaceholder,
    help: s.timeHelp,
    mono: true,
    maxLength: 24,
    ...unless('time'),
  }),
  timeUnit: field.select(s.timeUnit, { s: s.sec, min: s.min, h: s.hr, d: s.day }, 'h'),
  speed: field.number(s.speed, 80, { min: 0, max: MAX_INPUT, ...unless('speed') }),
  speedUnit: field.select(
    s.speedUnit,
    { kmh: s.kmh, mph: s.mph, ms: s.ms, kn: s.kn, fts: s.fts },
    'kmh',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
