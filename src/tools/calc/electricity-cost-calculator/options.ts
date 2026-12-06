import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  power: field.number(s.power, 100, { min: 0, max: 100_000, unit: s.watts, help: s.powerHelp }),
  hours: field.number(s.hours, 5, { min: 0, max: 24, step: 0.25, unit: s.hoursUnit }),
  days: field.number(s.days, 7, { min: 1, max: 7, step: 1, unit: s.daysUnit }),
  devices: field.number(s.devices, 1, { min: 1, max: 10_000, step: 1 }),
  price: field.number(s.price, 0.3, { min: 0, step: 0.01, help: s.priceHelp }),
  currency: field.text(s.currency, '', { placeholder: s.currencyPlaceholder, maxLength: 4 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
