import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  direction: field.segmented(
    s.mirror,
    { horizontal: s.horizontal, vertical: s.vertical, both: s.both },
    'horizontal',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
