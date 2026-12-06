import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  query: field.text(s.search, '', {
    placeholder: s.searchPlaceholder,
    help: s.searchHelp,
    maxLength: 200,
  }),
  direction: field.segmented(
    s.direction,
    { all: s.all, request: s.request, response: s.response },
    'all',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
