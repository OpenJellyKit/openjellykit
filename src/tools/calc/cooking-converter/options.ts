import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const UNITS = {
  cup: s.cup,
  metricCup: s.metricCup,
  tbsp: s.tbsp,
  tsp: s.tsp,
  flOz: s.flOz,
  ml: s.ml,
  l: s.l,
  g: s.g,
  kg: s.kg,
  oz: s.oz,
  lb: s.lb,
} as const;

export const fields = {
  amount: field.text(s.amount, '2', { help: s.amountHelp, inputMode: 'text', maxLength: 40 }),
  from: field.select(s.from, UNITS, 'cup'),
  to: field.select(s.to, UNITS, 'g'),
  ingredient: field.select(
    s.ingredient,
    {
      flour: s.flour,
      breadFlour: s.breadFlour,
      wholeWheatFlour: s.wholeWheatFlour,
      sugar: s.sugar,
      brownSugar: s.brownSugar,
      powderedSugar: s.powderedSugar,
      butter: s.butter,
      oil: s.oil,
      water: s.water,
      milk: s.milk,
      cream: s.cream,
      honey: s.honey,
      mapleSyrup: s.mapleSyrup,
      rice: s.rice,
      oats: s.oats,
      cocoa: s.cocoa,
      salt: s.salt,
    },
    'flour',
    { help: s.ingredientHelp },
  ),
  servingsFrom: field.number(s.servingsFrom, 4, { min: 0, max: 10000 }),
  servingsTo: field.number(s.servingsTo, 4, { min: 0, max: 10000 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Unit = Options['from'];
export type Ingredient = Options['ingredient'];
