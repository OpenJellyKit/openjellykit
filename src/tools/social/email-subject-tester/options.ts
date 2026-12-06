import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  preheader: field.text(s.preheader, '', {
    placeholder: s.preheaderPlaceholder,
    maxLength: 300,
    help: s.preheaderHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
