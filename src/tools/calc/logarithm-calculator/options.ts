import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  x: field.number(s.x, 1024),
  base: field.segmented(
    s.base,
    { '10': s.base10, '2': s.base2, e: s.baseE, custom: s.custom },
    '2',
  ),
  customBase: field.number(s.customBase, 3, {
    help: s.customBaseHelp,
    when: (values) => values.base === 'custom',
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
