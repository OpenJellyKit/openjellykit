import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  fixedCosts: field.number(s.fixedCosts, 50_000, { min: 0, step: 1000, help: s.fixedHelp }),
  price: field.number(s.price, 25, { min: 0, step: 0.5 }),
  variableCost: field.number(s.variableCost, 10, { min: 0, step: 0.5, help: s.variableHelp }),
  targetProfit: field.number(s.targetProfit, 0, { min: 0, step: 1000, help: s.targetHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
