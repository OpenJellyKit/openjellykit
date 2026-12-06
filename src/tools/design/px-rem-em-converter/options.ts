import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  value: field.number(s.value, 24, { min: -100000, max: 100000, step: 1 }),
  from: field.segmented(s.from, { px: s.px, rem: s.rem, em: s.em }, 'px'),
  root: field.number(s.root, 16, { min: 1, max: 1000, step: 1, unit: s.px, help: s.rootHelp }),
  parent: field.number(s.parent, 16, {
    min: 1,
    max: 1000,
    step: 1,
    unit: s.px,
    help: s.parentHelp,
  }),
  list: field.text(s.list, s.sample, {
    multiline: true,
    mono: true,
    maxLength: 4000,
    placeholder: s.listPlaceholder,
    help: s.listHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
