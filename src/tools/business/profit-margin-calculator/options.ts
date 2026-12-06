import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const inMode = (mode: string) => ({
  when: (values: Record<string, FieldValue>) => values.mode === mode,
});

export const fields = {
  mode: field.segmented(
    s.mode,
    { price: s.fromPrice, margin: s.fromMargin, markup: s.fromMarkup },
    'price',
  ),
  cost: field.number(s.cost, 60, { min: 0, step: 1, help: s.costHelp }),
  price: field.number(s.price, 100, { min: 0, step: 1, ...inMode('price') }),
  margin: field.number(s.margin, 40, {
    max: 99.99,
    step: 1,
    unit: '%',
    help: s.marginHelp,
    ...inMode('margin'),
  }),
  markup: field.number(s.markup, 50, {
    min: -99.99,
    step: 5,
    unit: '%',
    help: s.markupHelp,
    ...inMode('markup'),
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
