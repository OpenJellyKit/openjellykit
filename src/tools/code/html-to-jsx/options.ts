import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  wrap: field.segmented(s.wrap, { none: s.wrapNone, component: s.wrapComponent }, 'none'),
  componentName: field.text(s.componentName, code`MyComponent`, {
    mono: true,
    maxLength: 60,
    when: (values) => values.wrap === 'component',
  }),
  keepComments: field.toggle(s.keepComments, true),
  uncontrolled: field.toggle(s.uncontrolled, true, { help: s.uncontrolledHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
