import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { format: s.format, minify: s.minify }, 'format'),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, tab: s.tabs }, '2', {
    when: (v) => v.mode === 'format',
  }),
  mergeRules: field.toggle(s.mergeRules, true, {
    help: s.mergeRulesHelp,
    when: (v) => v.mode === 'minify',
  }),
  keepImportant: field.toggle(s.keepImportant, true, {
    help: s.keepImportantHelp,
    when: (v) => v.mode === 'minify',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
