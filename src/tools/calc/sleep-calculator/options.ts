import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { wake: s.modeWake, bed: s.modeBed }, 'wake'),
  wakeAt: field.text(s.wakeAt, '7:00', {
    placeholder: s.timePlaceholder,
    maxLength: 16,
    when: (values) => values.mode === 'wake',
  }),
  bedAt: field.text(s.bedAt, '22:30', {
    placeholder: s.timePlaceholder,
    maxLength: 16,
    when: (values) => values.mode === 'bed',
  }),
  fallAsleep: field.number(s.fallAsleep, 15, {
    min: 0,
    max: 120,
    step: 1,
    unit: s.minutesUnit,
    help: s.fallAsleepHelp,
  }),
  cycle: field.number(s.cycle, 90, {
    min: 60,
    max: 120,
    step: 1,
    unit: s.minutesUnit,
    help: s.cycleHelp,
  }),
  clock: field.segmented(s.clock, { '24': s.clock24, '12': s.clock12 }, '24'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
