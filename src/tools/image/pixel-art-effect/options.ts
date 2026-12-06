import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  block: field.slider(s.block, 8, { min: 2, max: 64, step: 1, unit: s.px }),
  colors: field.select(
    s.colors,
    {
      '0': s.allColors,
      '4': s.count(4),
      '8': s.count(8),
      '16': s.count(16),
      '32': s.count(32),
      '64': s.count(64),
    },
    '16',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
