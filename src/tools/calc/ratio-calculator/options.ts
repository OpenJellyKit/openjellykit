import { field, type Fields, type FieldValue } from '@/lib/fields';
import { s } from './strings';

type Values = Record<string, FieldValue>;

const shownUnlessUnknown = (term: string) => ({
  when: (values: Values) => values.mode !== 'solve' || values.missing !== term,
});
const solvingAndShown = (term: string) => ({
  when: (values: Values) => values.mode === 'solve' && values.missing !== term,
});

/*
 * One set of four terms serves both calculations. Whichever term is the
 * unknown is hidden, so the form always shows exactly what must be entered.
 */
export const fields = {
  mode: field.segmented(s.mode, { simplify: s.simplify, solve: s.solve }, 'simplify'),
  missing: field.segmented(s.missing, { a: s.a, b: s.b, c: s.c, d: s.d }, 'd', {
    when: (values: Values) => values.mode === 'solve',
  }),
  a: field.number(s.termA, 1920, shownUnlessUnknown('a')),
  b: field.number(s.termB, 1080, shownUnlessUnknown('b')),
  c: field.number(s.termC, 1280, solvingAndShown('c')),
  d: field.number(s.termD, 720, solvingAndShown('d')),
} satisfies Fields;
