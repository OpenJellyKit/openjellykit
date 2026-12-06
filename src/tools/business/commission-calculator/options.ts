import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const tiered = { when: (values: Record<string, FieldValue>) => values.structure === 'tiered' };

export const fields = {
  sales: field.number(s.sales, 120_000, { min: 0, step: 1000, help: s.salesHelp }),
  structure: field.segmented(s.structure, { flat: s.flat, tiered: s.tiered }, 'tiered'),
  rate: field.number(s.rate, 5, {
    min: 0,
    max: 100,
    step: 0.5,
    unit: '%',
    when: (values) => values.structure === 'flat',
  }),
  tiers: field.text(s.tiers, s.tiersDefault, {
    multiline: true,
    mono: true,
    maxLength: 2000,
    placeholder: s.tiersPlaceholder,
    help: s.tiersHelp,
    ...tiered,
  }),
  method: field.select(s.method, { marginal: s.marginal, whole: s.whole }, 'marginal', tiered),
  basePay: field.number(s.basePay, 0, { min: 0, step: 500, help: s.basePayHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
