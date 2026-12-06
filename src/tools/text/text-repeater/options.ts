import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  count: field.number(s.count, 10, { min: 1, max: 100_000, step: 1, unit: s.times }),
  separator: field.select(
    s.separator,
    { newline: s.newline, space: s.space, none: s.nothing, comma: s.comma, custom: s.custom },
    'newline',
  ),
  custom: field.text(s.customSeparator, ' | ', {
    placeholder: s.customPlaceholder,
    maxLength: 1000,
    help: s.customHelp,
    when: (v) => v.separator === 'custom',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
