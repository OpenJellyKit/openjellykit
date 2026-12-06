import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { shift: s.shift, between: s.between }, 'shift'),
  start: field.text(s.startTime, '09:30', {
    mono: true,
    placeholder: s.timePlaceholder,
    help: s.timeHelp,
    maxLength: 32,
  }),
  operation: field.segmented(s.operation, { add: s.add, subtract: s.subtract }, 'add', {
    when: (values) => values.mode === 'shift',
  }),
  amount: field.text(s.amount, '2h 45m', {
    mono: true,
    placeholder: s.amountPlaceholder,
    help: s.amountHelp,
    maxLength: 200,
    when: (values) => values.mode === 'shift',
  }),
  end: field.text(s.endTime, '17:15', {
    mono: true,
    placeholder: s.timePlaceholder,
    maxLength: 32,
    when: (values) => values.mode === 'between',
  }),
  clock12: field.toggle(s.clock12, false),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
