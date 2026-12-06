import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  form: field.segmented(s.form, { NFC: 'NFC', NFD: 'NFD', NFKC: 'NFKC', NFKD: 'NFKD' }, 'NFC', {
    help: s.formHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
