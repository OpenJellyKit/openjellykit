import { field, type Fields, type FieldValue, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const known = (term: string) => ({
  when: (values: Record<string, FieldValue>) => values.unknown !== term,
});

export const fields = {
  unknown: field.segmented(s.unknown, { a: s.termA, b: s.termB, c: s.termC, d: s.termD }, 'd', {
    help: s.unknownHelp,
  }),
  a: field.number(s.valueA, 3, known('a')),
  b: field.number(s.valueB, 4, known('b')),
  c: field.number(s.valueC, 9, known('c')),
  d: field.number(s.valueD, 12, known('d')),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
