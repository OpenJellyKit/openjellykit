import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  pattern: field.text(s.pattern, String.raw`\s*[,;]\s*`, {
    mono: true,
    placeholder: s.patternPlaceholder,
  }),
  trim: field.toggle(s.trim, true),
  dropEmpty: field.toggle(s.dropEmpty, true),
  keepDelimiters: field.toggle(s.keepDelimiters, false, { help: s.keepDelimitersHelp }),
  format: field.segmented(s.format, { lines: s.lines, json: s.json }, 'lines'),
  ignoreCase: field.toggle(s.ignoreCase),
  multiline: field.toggle(s.multiline),
  dotAll: field.toggle(s.dotAll),
  unicode: field.toggle(s.unicode),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
