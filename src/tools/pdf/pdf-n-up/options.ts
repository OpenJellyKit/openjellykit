import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  perSheet: field.segmented(
    s.perSheet,
    { '2': '2', '4': '4', '6': '6', '9': '9', '16': '16' },
    '4',
  ),
  sheet: field.select(
    s.sheet,
    {
      a4: 'A4',
      letter: s.letter,
      a3: 'A3',
      legal: s.legal,
      tabloid: s.tabloid,
      source: s.sameAsPages,
    },
    'a4',
  ),
  orientation: field.segmented(
    s.orientation,
    { auto: s.auto, portrait: s.portrait, landscape: s.landscape },
    'auto',
  ),
  order: field.select(
    s.order,
    { across: s.across, down: s.down, 'across-rtl': s.acrossRtl, 'down-rtl': s.downRtl },
    'across',
  ),
  margin: field.number(s.margin, 5, { min: 0, max: 50, step: 1, unit: s.mm }),
  gap: field.number(s.gap, 4, { min: 0, max: 50, step: 1, unit: s.mm }),
  border: field.toggle(s.border),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
