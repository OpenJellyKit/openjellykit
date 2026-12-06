import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  view: field.segmented(s.view, { split: s.sideBySide, inline: s.inline }, 'split'),
  ignoreCase: field.toggle(s.ignoreCase),
  ignoreWhitespace: field.toggle(s.ignoreWhitespace),
  asJson: field.toggle(s.asJson, false, { help: s.asJsonHelp }),
  showUnchanged: field.toggle(s.showUnchanged),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
