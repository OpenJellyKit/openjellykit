import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  split: field.select(
    s.split,
    { lines: s.splitLines, words: s.splitWords, comma: s.splitComma, column: s.splitColumn },
    'lines',
  ),
  column: field.text(s.column, '', {
    mono: true,
    maxLength: 500,
    placeholder: s.columnPlaceholder,
    help: s.columnHelp,
    when: (v) => v.split === 'column',
  }),
  header: field.toggle(s.header, true, { when: (v) => v.split === 'column' }),
  ignoreCase: field.toggle(s.ignoreCase, false),
  trim: field.toggle(s.trim, true, { when: (v) => v.split !== 'words' }),
  skipBlank: field.toggle(s.skipBlank, true, { when: (v) => v.split !== 'words' }),
  sort: field.segmented(s.sort, { count: s.sortCount, value: s.sortValue }, 'count'),
} satisfies Fields;

export type FrequencyOptions = FieldValues<typeof fields>;
