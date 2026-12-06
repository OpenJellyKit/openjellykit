import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  query: field.text(s.query, '', { placeholder: s.queryPlaceholder, maxLength: 1000 }),
  mode: field.segmented(s.mode, { text: s.modeText, regex: s.modeRegex }, 'text'),
  matchCase: field.toggle(s.matchCase),
  wholeWord: field.toggle(s.wholeWord, false, { when: (values) => values.mode === 'text' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
