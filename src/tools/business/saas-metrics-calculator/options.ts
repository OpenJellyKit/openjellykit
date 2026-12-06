import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  startMrr: field.number(s.startMrr, 50_000, { min: 0, step: 100, help: s.startMrrHelp }),
  newMrr: field.number(s.newMrr, 6_000, { min: 0, step: 100, help: s.newMrrHelp }),
  expansionMrr: field.number(s.expansionMrr, 2_000, { min: 0, step: 100, help: s.expansionHelp }),
  contractionMrr: field.number(s.contractionMrr, 500, {
    min: 0,
    step: 100,
    help: s.contractionHelp,
  }),
  churnedMrr: field.number(s.churnedMrr, 1_500, { min: 0, step: 100, help: s.churnedHelp }),
  startCustomers: field.number(s.startCustomers, 500, { min: 0, step: 1 }),
  newCustomers: field.number(s.newCustomers, 60, { min: 0, step: 1 }),
  lostCustomers: field.number(s.lostCustomers, 15, { min: 0, step: 1 }),
  grossMargin: field.number(s.grossMargin, 80, {
    min: 0,
    max: 100,
    step: 1,
    unit: '%',
    help: s.grossMarginHelp,
  }),
  salesMarketing: field.number(s.salesMarketing, 45_000, {
    min: 0,
    step: 1000,
    help: s.salesMarketingHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
