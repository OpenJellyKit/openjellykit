import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  from: field.select(
    s.from,
    { auto: s.detect, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
  to: field.select(
    s.to,
    { comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'comma',
  ),
  quoteAll: field.toggle(s.quoteAll, false, { help: s.quoteAllHelp }),
  lineEnding: field.segmented(s.lineEnding, { lf: s.lf, crlf: s.crlf }, 'lf'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
