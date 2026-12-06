import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  key: field.text(s.key, '', {
    mono: true,
    maxLength: 1000,
    placeholder: s.keyPlaceholder,
    help: s.keyHelp,
  }),
  ignoreCase: field.toggle(s.ignoreCase, false),
  trim: field.toggle(s.trim, false),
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

export type DiffOptions = FieldValues<typeof fields>;
