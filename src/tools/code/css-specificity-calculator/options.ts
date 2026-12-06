import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  selectors: field.text(s.selectors, s.sample, {
    multiline: true,
    mono: true,
    maxLength: 20_000,
    placeholder: s.placeholder,
    help: s.selectorsHelp,
  }),
  order: field.segmented(
    s.order,
    { specificity: s.bySpecificity, input: s.asWritten },
    'specificity',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
