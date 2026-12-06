import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_PEOPLE = 500;
export const MAX_ITEMS_LENGTH = 10_000;

const byItem = (values: Record<string, unknown>) => values.mode === 'items';
const evenly = (values: Record<string, unknown>) => values.mode !== 'items';

export const fields = {
  mode: field.segmented(s.splitLabel, { even: s.evenly, items: s.byItem }, 'even'),
  subtotal: field.number(s.subtotalLabel, 120, {
    min: 0,
    step: 0.01,
    help: s.subtotalHelp,
    when: evenly,
  }),
  people: field.number(s.peopleLabel, 4, { min: 1, max: MAX_PEOPLE, step: 1, when: evenly }),
  items: field.text(s.itemsLabel, s.itemsSample, {
    multiline: true,
    placeholder: s.itemsPlaceholder,
    maxLength: MAX_ITEMS_LENGTH,
    help: s.itemsHelp,
    when: byItem,
  }),
  tax: field.number(s.taxLabel, 0, {
    min: 0,
    max: 100,
    step: 0.001,
    unit: s.percent,
    help: s.taxHelp,
  }),
  tip: field.number(s.tipLabel, 15, { min: 0, max: 100, step: 1, unit: s.percent }),
  tipOn: field.segmented(
    s.tipOnLabel,
    { subtotal: s.tipOnSubtotal, total: s.tipOnTotal },
    'subtotal',
  ),
  rounding: field.segmented(s.roundingLabel, { cent: s.roundCents, whole: s.roundWhole }, 'cent'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
