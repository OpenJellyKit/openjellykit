import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_LENGTH, MIN_LENGTH } from './limits';
import { s } from './strings';

export const fields = {
  format: field.segmented(
    s.format,
    { digits: s.digits, letters: s.letters, hex: s.hex },
    'digits',
    { help: s.formatHelp },
  ),
  length: field.slider(s.length, 10, {
    min: MIN_LENGTH,
    max: MAX_LENGTH,
    step: 1,
    unit: s.characters,
  }),
  grouping: field.select(
    s.grouping,
    { none: s.groupNone, halves: s.groupHalves, fours: s.groupFours, fives: s.groupFives },
    'halves',
  ),
  separator: field.segmented(s.separator, { hyphen: s.hyphen, space: s.space }, 'hyphen', {
    when: (values) => values.grouping !== 'none',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
