import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { characters: s.characters, words: s.words }, 'characters'),
  scope: field.segmented(s.scope, { line: s.eachLine, whole: s.wholeText }, 'line', {
    help: s.scopeHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
