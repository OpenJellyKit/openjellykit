import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  delimiter: field.select(
    s.delimiter,
    { auto: s.auto, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
  header: field.toggle(s.header, true),
  missingTokens: field.toggle(s.missingTokens, true),
  bins: field.slider(s.bins, 10, { min: 3, max: 30 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
