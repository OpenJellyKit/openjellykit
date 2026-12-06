import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const when = (target: string) => ({
  when: (values: Record<string, FieldValue>) => values.target === target,
});

export const fields = {
  number: field.text(s.number, '2.675', {
    help: s.numberHelp,
    inputMode: 'decimal',
    maxLength: 200,
  }),
  target: field.segmented(
    s.roundTo,
    { places: s.toPlaces, multiple: s.toMultiple, significant: s.toSignificant },
    'places',
  ),
  places: field.number(s.places, 2, {
    min: -20,
    max: 20,
    step: 1,
    help: s.placesHelp,
    ...when('places'),
  }),
  multiple: field.text(s.multiple, '0.05', {
    help: s.multipleHelp,
    inputMode: 'decimal',
    maxLength: 100,
    ...when('multiple'),
  }),
  significant: field.number(s.significant, 3, { min: 1, max: 30, step: 1, ...when('significant') }),
  rule: field.select(
    s.rule,
    {
      halfUp: s.halfUp,
      halfDown: s.halfDown,
      halfEven: s.halfEven,
      halfOdd: s.halfOdd,
      halfCeiling: s.halfCeiling,
      halfFloor: s.halfFloor,
      ceiling: s.ceiling,
      floor: s.floor,
      up: s.up,
      down: s.down,
    },
    'halfUp',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Rule = Options['rule'];
