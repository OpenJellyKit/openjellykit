import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  amount: field.number(s.amount, 10, { min: 0 }),
  unit: field.select(
    s.unit,
    {
      B: s.unitB,
      KB: s.unitKB,
      KiB: s.unitKiB,
      MB: s.unitMB,
      MiB: s.unitMiB,
      GB: s.unitGB,
      GiB: s.unitGiB,
    },
    'MiB',
  ),
  fill: field.segmented(s.fill, { zeros: s.zeros, random: s.random, text: s.text }, 'zeros'),
  pattern: field.text(s.pattern, s.defaultPattern, {
    multiline: true,
    maxLength: 4096,
    help: s.patternHelp,
    when: (values) => values.fill === 'text',
  }),
  name: field.text(s.name, '', { placeholder: s.namePlaceholder, maxLength: 200 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
