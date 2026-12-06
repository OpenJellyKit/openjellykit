import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  income: field.number(s.income, 60_000, { min: 0, step: 1000, help: s.incomeHelp }),
  expenses: field.number(s.expenses, 8000, { min: 0, step: 500, help: s.expensesHelp }),
  taxRate: field.number(s.taxRate, 25, { min: 0, max: 95, step: 1, unit: '%', help: s.taxHelp }),
  weeksOff: field.number(s.weeksOff, 6, {
    min: 0,
    max: 51,
    step: 1,
    unit: s.weeksUnit,
    help: s.weeksHelp,
  }),
  daysPerWeek: field.number(s.daysPerWeek, 5, { min: 0.5, max: 7, step: 0.5, unit: s.daysUnit }),
  hoursPerDay: field.number(s.hoursPerDay, 8, { min: 0.5, max: 24, step: 0.5, unit: s.hoursUnit }),
  billable: field.number(s.billable, 65, {
    min: 1,
    max: 100,
    step: 5,
    unit: '%',
    help: s.billableHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
