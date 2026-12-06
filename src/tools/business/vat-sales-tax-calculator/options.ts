import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const when = (direction: string) => ({
  when: (values: Record<string, FieldValue>) => values.direction === direction,
});

/* The price means something different in each direction, so each has its own labelled field. */
export const fields = {
  direction: field.segmented(s.direction, { add: s.add, remove: s.remove }, 'add'),
  net: field.number(s.netAmount, 100, { min: 0, step: 1, ...when('add') }),
  gross: field.number(s.grossAmount, 120, { min: 0, step: 1, ...when('remove') }),
  rate: field.number(s.rate, 20, { min: 0, max: 100, step: 0.5, unit: '%', help: s.rateHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
