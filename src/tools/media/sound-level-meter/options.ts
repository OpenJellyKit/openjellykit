import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  response: field.segmented(s.response, { fast: s.fast, slow: s.slow }, 'fast', {
    help: s.responseHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
