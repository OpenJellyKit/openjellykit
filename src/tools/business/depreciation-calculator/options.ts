import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  cost: field.number(s.cost, 50_000, { min: 0, step: 100, help: s.costHelp }),
  salvage: field.number(s.salvage, 5_000, { min: 0, step: 100, help: s.salvageHelp }),
  life: field.number(s.life, 5, { min: 1, max: 100, step: 1, unit: s.years }),
  method: field.select(
    s.method,
    { straight: s.straightLine, declining: s.decliningBalance, syd: s.sumOfYears },
    'straight',
  ),
  factor: field.select(
    s.factor,
    { '1.5': s.factor150, '2': s.factor200, '2.5': s.factor250, '3': s.factor300 },
    '2',
    { when: (values) => values.method === 'declining' },
  ),
  switchToStraight: field.toggle(s.switchToStraight, true, {
    help: s.switchHelp,
    when: (values) => values.method === 'declining',
  }),
  firstYearMonths: field.number(s.firstYearMonths, 12, {
    min: 1,
    max: 12,
    step: 1,
    unit: s.months,
    help: s.firstYearHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
