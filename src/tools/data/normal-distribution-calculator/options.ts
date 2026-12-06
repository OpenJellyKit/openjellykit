import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mean: field.number(s.mean, 100, { help: s.meanHelp }),
  sd: field.number(s.sd, 15, { min: 0, help: s.sdHelp }),
  find: field.select(
    s.find,
    {
      below: s.findBelow,
      above: s.findAbove,
      between: s.findBetween,
      outside: s.findOutside,
      value: s.findValue,
    },
    'below',
  ),
  x: field.number(s.x, 115, { when: (v) => v.find === 'below' || v.find === 'above' }),
  lower: field.number(s.lower, 85, {
    when: (v) => v.find === 'between' || v.find === 'outside',
  }),
  upper: field.number(s.upper, 115, {
    when: (v) => v.find === 'between' || v.find === 'outside',
  }),
  percent: field.number(s.percent, 95, {
    min: 0,
    max: 100,
    unit: '%',
    help: s.percentHelp,
    when: (v) => v.find === 'value',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
