import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { count: s.modeCount, percent: s.modePercent }, 'count'),
  count: field.number(s.count, 5, {
    min: 1,
    max: 10_000_000,
    step: 1,
    when: (v) => v.mode === 'count',
  }),
  percent: field.number(s.percent, 10, {
    min: 0.1,
    max: 100,
    step: 0.1,
    unit: '%',
    when: (v) => v.mode === 'percent',
  }),
  stratify: field.text(s.stratify, '', {
    mono: true,
    maxLength: 500,
    placeholder: s.stratifyPlaceholder,
    help: s.stratifyHelp,
  }),
  keepOrder: field.toggle(s.keepOrder, true),
  seed: field.text(s.seed, '', {
    mono: true,
    maxLength: 200,
    placeholder: s.seedPlaceholder,
    help: s.seedHelp,
  }),
  header: field.toggle(s.header, true),
  delimiter: field.select(
    s.delimiter,
    {
      auto: s.delimiterAuto,
      comma: s.delimiterComma,
      semicolon: s.delimiterSemicolon,
      tab: s.delimiterTab,
      pipe: s.delimiterPipe,
    },
    'auto',
  ),
} satisfies Fields;

export type SampleOptions = FieldValues<typeof fields>;
