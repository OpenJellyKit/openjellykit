import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  columns: field.text(s.columns, '#1, #2', { mono: true, maxLength: 2000, help: s.columnsHelp }),
  separator: field.text(s.separator, ' ', { mono: true, maxLength: 100, help: s.separatorHelp }),
  name: field.text(s.name, 'merged', { maxLength: 200 }),
  skipEmpty: field.toggle(s.skipEmpty, true, { help: s.skipEmptyHelp }),
  trim: field.toggle(s.trim, true),
  keep: field.toggle(s.keep, true),
  position: field.segmented(s.position, { end: s.positionEnd, start: s.positionStart }, 'end'),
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

export type MergeOptions = FieldValues<typeof fields>;
