import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  price: field.number(s.price, 80, { min: 0, step: 1 }),
  discounts: field.text(s.discounts, '20%', {
    placeholder: s.discountsPlaceholder,
    help: s.discountsHelp,
    maxLength: 400,
    inputMode: 'text',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
