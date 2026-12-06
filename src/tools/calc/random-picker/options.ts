import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_ENTRIES, MAX_TEXT } from './logic';
import { s } from './strings';

export const fields = {
  entries: field.text(s.entries, s.sampleEntries, {
    multiline: true,
    maxLength: MAX_TEXT,
    help: s.entriesHelp,
  }),
  splitOn: field.segmented(s.splitOn, { lines: s.lines, commas: s.commas }, 'lines'),
  mode: field.segmented(s.mode, { pick: s.pick, shuffle: s.shuffle }, 'pick'),
  count: field.number(s.count, 1, {
    min: 1,
    max: MAX_ENTRIES,
    step: 1,
    when: (values) => values.mode === 'pick',
  }),
  merge: field.toggle(s.merge, false, { help: s.mergeHelp }),
  numbered: field.toggle(s.numbered, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
