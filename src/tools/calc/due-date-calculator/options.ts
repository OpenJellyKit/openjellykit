import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  method: field.select(
    s.method,
    {
      lmp: s.methodLmp,
      conception: s.methodConception,
      ivf3: s.methodIvf3,
      ivf5: s.methodIvf5,
    },
    'lmp',
  ),
  date: field.text(s.date, '2026-05-20', {
    mono: true,
    placeholder: s.datePlaceholder,
    help: s.dateHelp,
    maxLength: 32,
  }),
  cycleLength: field.number(s.cycleLength, 28, {
    min: 20,
    max: 45,
    step: 1,
    unit: s.daysUnit,
    help: s.cycleHelp,
    when: (values) => values.method === 'lmp',
  }),
  asOf: field.text(s.asOf, '', {
    mono: true,
    placeholder: s.asOfPlaceholder,
    help: s.asOfHelp,
    maxLength: 32,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
