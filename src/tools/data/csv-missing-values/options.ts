import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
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
  blankIsEmpty: field.toggle(s.blankIsEmpty, true),
  placeholders: field.toggle(s.placeholders, false, { help: s.placeholdersHelp }),
} satisfies Fields;

export type MissingOptions = FieldValues<typeof fields>;
