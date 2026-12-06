import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_COUNT, MAX_PLACES } from './logic';
import { s } from './strings';

export const fields = {
  min: field.number(s.min, 1),
  max: field.number(s.max, 100, { help: s.rangeHelp }),
  kind: field.segmented(s.kind, { integer: s.integers, decimal: s.decimals }, 'integer'),
  places: field.slider(
    s.places,
    2,
    { min: 1, max: MAX_PLACES, step: 1 },
    { when: (values) => values.kind === 'decimal' },
  ),
  count: field.number(s.count, 1, { min: 1, max: MAX_COUNT, step: 1 }),
  unique: field.toggle(s.unique, false, {
    help: s.uniqueHelp,
    when: (values) => Number(values.count) > 1,
  }),
  sort: field.segmented(s.sort, { none: s.asDrawn, asc: s.ascending, desc: s.descending }, 'none', {
    when: (values) => Number(values.count) > 1,
  }),
  separator: field.select(
    s.separator,
    { newline: s.newLine, comma: s.comma, space: s.space },
    'newline',
    { when: (values) => Number(values.count) > 1 },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
