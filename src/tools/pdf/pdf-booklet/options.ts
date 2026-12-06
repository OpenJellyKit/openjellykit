import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  sheet: field.select(
    s.sheet,
    { a4: 'A4', letter: s.letter, a3: 'A3', tabloid: s.tabloid, source: s.fullSize },
    'a4',
    { help: s.sheetHelp },
  ),
  binding: field.segmented(s.binding, { left: s.left, right: s.right }, 'left', {
    help: s.bindingHelp,
  }),
  gutter: field.number(s.gutter, 0, { min: 0, max: 30, step: 1, unit: s.mm }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
