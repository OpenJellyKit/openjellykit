import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  network: field.text(s.network, '10.20.0.0/16', {
    placeholder: s.networkPlaceholder,
    help: s.networkHelp,
    mono: true,
    maxLength: 64,
  }),
  by: field.segmented(s.splitBy, { count: s.byCount, prefix: s.byPrefix }, 'count'),
  count: field.number(s.count, 4, {
    min: 1,
    max: 2 ** 32,
    step: 1,
    help: s.countHelp,
    when: (values) => values.by === 'count',
  }),
  newPrefix: field.number(s.newPrefix, 24, {
    min: 0,
    max: 32,
    step: 1,
    help: s.newPrefixHelp,
    when: (values) => values.by === 'prefix',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
