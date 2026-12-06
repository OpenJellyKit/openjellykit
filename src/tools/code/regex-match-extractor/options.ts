import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  pattern: field.text(s.pattern, String.raw`[\w.+-]+@([\w-]+(?:\.[\w-]+)+)`, {
    mono: true,
    placeholder: s.patternPlaceholder,
  }),
  take: field.segmented(
    s.take,
    { match: s.wholeMatch, group: s.oneGroup, groups: s.allGroups },
    'match',
  ),
  group: field.text(s.group, '1', {
    mono: true,
    placeholder: s.groupPlaceholder,
    help: s.groupHelp,
    when: (values) => values.take === 'group',
  }),
  format: field.segmented(s.format, { lines: s.lines, csv: s.csv, json: s.json }, 'lines'),
  unique: field.toggle(s.unique, false),
  ignoreCase: field.toggle(s.ignoreCase),
  multiline: field.toggle(s.multiline),
  dotAll: field.toggle(s.dotAll),
  unicode: field.toggle(s.unicode),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
