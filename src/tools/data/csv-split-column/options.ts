import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  column: field.text(s.column, '#1', { mono: true, maxLength: 500, help: s.columnHelp }),
  mode: field.segmented(s.mode, { separator: s.modeSeparator, widths: s.modeWidths }, 'separator'),
  separator: field.text(s.separator, ' ', {
    mono: true,
    maxLength: 100,
    help: s.separatorHelp,
    when: (values) => values.mode === 'separator',
  }),
  maxParts: field.number(s.maxParts, 2, {
    min: 0,
    max: 1000,
    step: 1,
    help: s.maxPartsHelp,
    when: (values) => values.mode === 'separator',
  }),
  widths: field.text(s.widths, '3, 4', {
    mono: true,
    maxLength: 1000,
    help: s.widthsHelp,
    when: (values) => values.mode === 'widths',
  }),
  names: field.text(s.names, '', { maxLength: 4000, help: s.namesHelp }),
  trim: field.toggle(s.trim, true),
  keep: field.toggle(s.keep, false),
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

export type SplitOptions = FieldValues<typeof fields>;
