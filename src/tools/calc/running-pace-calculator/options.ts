import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const unless = (solve: string) => ({
  when: (values: Record<string, FieldValue>) => values.solve !== solve,
});

export const fields = {
  solve: field.segmented(
    s.solve,
    { pace: s.solvePace, time: s.solveTime, distance: s.solveDistance },
    'pace',
  ),
  distance: field.number(s.distance, 10, { min: 0, max: 1000, ...unless('distance') }),
  distanceUnit: field.segmented(s.distanceUnit, { km: s.km, mi: s.mi }, 'km'),
  time: field.text(s.time, '50:00', {
    placeholder: s.timePlaceholder,
    help: s.timeHelp,
    mono: true,
    maxLength: 16,
    ...unless('time'),
  }),
  pace: field.text(s.pace, '5:00', {
    placeholder: s.pacePlaceholder,
    help: s.paceHelp,
    mono: true,
    maxLength: 16,
    ...unless('pace'),
  }),
  paceUnit: field.segmented(s.paceUnit, { km: s.perKm, mi: s.perMi }, 'km'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
