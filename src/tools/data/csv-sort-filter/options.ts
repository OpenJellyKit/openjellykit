import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  sort: field.text(s.sort, '', {
    mono: true,
    maxLength: 2000,
    placeholder: s.sortPlaceholder,
    help: s.sortHelp,
  }),
  filters: field.text(s.filters, '', {
    mono: true,
    multiline: true,
    maxLength: 10000,
    placeholder: s.filtersPlaceholder,
    help: s.filtersHelp,
  }),
  match: field.segmented(s.match, { all: s.matchAll, any: s.matchAny }, 'all'),
  caseSensitive: field.toggle(s.caseSensitive, false),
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
  header: field.toggle(s.header, true),
} satisfies Fields;

export type SortFilterOptions = FieldValues<typeof fields>;
