import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  data: field.text(s.data, '15, 20, 35, 40, 50', {
    multiline: true,
    mono: true,
    maxLength: 2_000_000,
    placeholder: s.dataPlaceholder,
    help: s.dataHelp,
  }),
  mode: field.segmented(s.mode, { percentile: s.modePercentile, rank: s.modeRank }, 'percentile'),
  percent: field.number(s.percent, 40, {
    min: 0,
    max: 100,
    step: 1,
    unit: '%',
    when: (values) => values.mode === 'percentile',
  }),
  method: field.select(
    s.method,
    { inclusive: s.inclusive, exclusive: s.exclusive, nearest: s.nearest },
    'inclusive',
    { when: (values) => values.mode === 'percentile' },
  ),
  value: field.number(s.value, 35, { step: 1, when: (values) => values.mode === 'rank' }),
} satisfies Fields;

export type PercentileInputs = FieldValues<typeof fields>;
