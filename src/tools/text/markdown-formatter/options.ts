import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  headings: field.segmented(s.headings, { atx: s.headingsAtx, keep: s.headingsKeep }, 'atx', {
    help: s.headingsHelp,
  }),
  wrap: field.segmented(
    s.wrap,
    { preserve: s.wrapKeep, always: s.wrapAlways, never: s.wrapNever },
    'preserve',
  ),
  width: field.number(s.width, 80, {
    min: 40,
    max: 200,
    step: 1,
    unit: s.columns,
    when: (v) => v.wrap === 'always',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
