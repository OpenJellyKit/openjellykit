import { field, type Fields, type FieldValue } from '@/lib/fields';
import { MODE_LABELS } from './logic';
import { s } from './strings';

const when = (...modes: string[]) => ({
  when: (values: Record<string, FieldValue>) => modes.includes(String(values.mode)),
});

/*
 * The two numbers mean different things in each mode, so each mode has its own
 * pair of labelled fields. Only the pair for the current mode is shown.
 */
export const fields = {
  mode: field.select(s.question, MODE_LABELS, 'of'),
  ofPercent: field.number(s.percentageX, 20, { unit: '%', ...when('of') }),
  ofTotal: field.number(s.ofTheNumberY, 150, when('of')),
  partValue: field.number(s.partX, 30, when('is-what')),
  partTotal: field.number(s.totalY, 150, when('is-what')),
  changeFrom: field.number(s.startingValueX, 50, when('change')),
  changeTo: field.number(s.newValueY, 75, when('change')),
  adjustValue: field.number(s.startingValueX, 200, when('adjust')),
  adjustPercent: field.number(s.changeY, 15, {
    unit: '%',
    help: s.useANegativeNumber,
    ...when('adjust'),
  }),
} satisfies Fields;
