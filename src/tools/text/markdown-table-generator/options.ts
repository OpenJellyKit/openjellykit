import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  delimiter: field.select(
    s.delimiter,
    { auto: s.auto, comma: s.comma, tab: s.tab, semicolon: s.semicolon, pipe: s.pipe },
    'auto',
  ),
  header: field.toggle(s.header, true),
  align: field.segmented(
    s.align,
    { none: s.alignNone, left: s.alignLeft, center: s.alignCenter, right: s.alignRight },
    'none',
  ),
  pretty: field.toggle(s.pretty, true, { help: s.prettyHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
