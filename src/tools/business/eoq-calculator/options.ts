import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  annualDemand: field.number(s.annualDemand, 12_000, {
    min: 0,
    step: 100,
    unit: s.units,
    help: s.annualDemandHelp,
  }),
  orderCost: field.number(s.orderCost, 50, { min: 0, step: 1, help: s.orderCostHelp }),
  holdingCost: field.number(s.holdingCost, 2.5, { min: 0, step: 0.1, help: s.holdingCostHelp }),
  daysPerYear: field.number(s.daysPerYear, 365, {
    min: 1,
    max: 366,
    step: 1,
    unit: s.days,
    help: s.daysPerYearHelp,
  }),
  leadTime: field.number(s.leadTime, 7, { min: 0, step: 1, unit: s.days, help: s.leadTimeHelp }),
  demandSd: field.number(s.demandSd, 10, {
    min: 0,
    step: 1,
    unit: s.units,
    help: s.demandSdHelp,
  }),
  serviceLevel: field.select(
    s.serviceLevel,
    {
      '90': '90%',
      '95': '95%',
      '97.5': '97.5%',
      '98': '98%',
      '99': '99%',
      '99.5': '99.5%',
      '99.9': '99.9%',
    },
    '95',
    { help: s.serviceLevelHelp },
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
