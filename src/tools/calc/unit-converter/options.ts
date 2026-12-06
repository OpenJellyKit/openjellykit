import { field, type Fields, type FieldValue } from '@/lib/fields';
import { QUANTITIES, type QuantityId } from './logic';
import { s } from './strings';

function unitOptions(id: QuantityId): Record<string, string> {
  const quantity = QUANTITIES.find((candidate) => candidate.id === id);
  return Object.fromEntries(
    (quantity?.units ?? []).map((unit) => [unit.id, `${unit.name} (${unit.symbol})`]),
  );
}

const only = (id: QuantityId) => ({
  when: (values: Record<string, FieldValue>) => values.kind === id,
});

/*
 * The "from" unit depends on the kind of quantity. Declarative fields are
 * static, so there is one unit field per kind and `when` shows the right one.
 */
export const fields = {
  kind: field.select(
    s.kindOfUnit,
    Object.fromEntries(QUANTITIES.map((quantity) => [quantity.id, quantity.name])),
    'length',
  ),
  value: field.number(s.value, 1),
  length: field.select(s.from, unitOptions('length'), 'km', only('length')),
  mass: field.select(s.from, unitOptions('mass'), 'kg', only('mass')),
  temperature: field.select(s.from, unitOptions('temperature'), 'c', only('temperature')),
  volume: field.select(s.from, unitOptions('volume'), 'l', only('volume')),
  area: field.select(s.from, unitOptions('area'), 'm2', only('area')),
  speed: field.select(s.from, unitOptions('speed'), 'kmh', only('speed')),
  time: field.select(s.from, unitOptions('time'), 'h', only('time')),
  data: field.select(s.from, unitOptions('data'), 'gb', only('data')),
} satisfies Fields;
