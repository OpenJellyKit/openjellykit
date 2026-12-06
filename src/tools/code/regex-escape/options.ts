import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  flavor: field.segmented(s.flavor, { js: s.javascript, other: s.other }, 'js', {
    help: s.flavorHelp,
  }),
  form: field.segmented(
    s.form,
    { pattern: s.pattern, literal: s.literal, string: s.string },
    'pattern',
    {
      help: s.formHelp,
      when: (values) => values.flavor === 'js',
    },
  ),
  perLine: field.toggle(s.perLine, false, { help: s.perLineHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
