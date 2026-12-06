import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const SIZE_UNITS = {
  g: s.grams,
  kg: s.kilograms,
  oz: s.ounces,
  lb: s.pounds,
  ml: s.millilitres,
  l: s.litres,
  floz: s.fluidOunces,
  item: s.items,
} as const;

function pack(
  name: string,
  price: number,
  size: number,
  unit: keyof typeof SIZE_UNITS,
  help?: string,
) {
  return {
    price: field.number(s.price(name), price, { min: 0, max: 1_000_000_000 }),
    size: field.number(s.size(name), size, {
      min: 0,
      max: 1_000_000_000,
      ...(help ? { help } : {}),
    }),
    unit: field.select(s.unit(name), SIZE_UNITS, unit),
  };
}

const a = pack('A', 3.49, 500, 'g', s.sizeHelp);
const b = pack('B', 5.99, 1, 'kg');
const c = pack('C', 1.29, 200, 'g');
const d = pack('D', 0, 0, 'g', s.leaveEmpty);

export const fields = {
  aPrice: a.price,
  aSize: a.size,
  aUnit: a.unit,
  bPrice: b.price,
  bSize: b.size,
  bUnit: b.unit,
  cPrice: c.price,
  cSize: c.size,
  cUnit: c.unit,
  dPrice: d.price,
  dSize: d.size,
  dUnit: d.unit,
  per: field.select(
    s.showPer,
    {
      auto: s.auto,
      '100g': s.per100g,
      kg: s.perKg,
      oz: s.perOz,
      lb: s.perLb,
      '100ml': s.per100ml,
      l: s.perL,
      floz: s.perFloz,
      item: s.perItem,
    },
    'auto',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
