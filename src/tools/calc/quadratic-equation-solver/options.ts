import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  a: field.number(s.a, 2, { help: s.equationHelp }),
  b: field.number(s.b, -4),
  c: field.number(s.c, -6),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
