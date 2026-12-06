import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  query: field.text(s.search, '', {
    placeholder: s.searchPlaceholder,
    help: s.searchHelp,
    maxLength: 200,
  }),
  group: field.segmented(
    s.group,
    { all: s.all, '1': s.g1, '2': s.g2, '3': s.g3, '4': s.g4, '5': s.g5 },
    'all',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
