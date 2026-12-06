import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const wrapping = (v: Record<string, unknown>) => v.mode === 'wrap';

export const fields = {
  mode: field.segmented(s.mode, { wrap: s.wrap, unwrap: s.unwrap }, 'wrap'),
  width: field.number(s.width, 72, {
    min: 1,
    max: 1000,
    step: 1,
    unit: s.columns,
    when: wrapping,
  }),
  breakLongWords: field.toggle(s.breakLongWords, false, { when: wrapping }),
  keepIndent: field.toggle(s.keepIndent, true, { when: wrapping }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
