import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  separator: field.segmented(s.separator, { hyphen: s.hyphen, underscore: s.underscore }, 'hyphen'),
  maxLength: field.number(s.maxLength, 80, {
    min: 0,
    max: 500,
    step: 1,
    unit: s.characters,
    help: s.maxLengthHelp,
  }),
  lowercase: field.toggle(s.lowercase, true),
  asciiOnly: field.toggle(s.asciiOnly, true, { help: s.asciiOnlyHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
