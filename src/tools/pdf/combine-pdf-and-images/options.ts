import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  pageSize: field.select(
    s.pageSize,
    { match: s.matchPdf, a4: s.a4, letter: s.letter, image: s.imageSize },
    'match',
    { help: s.pageSizeHelp },
  ),
  turnToFit: field.toggle(s.turnToFit, true, {
    help: s.turnToFitHelp,
    when: (values) => values.pageSize !== 'image',
  }),
  // A page the image's own size has no margin to keep.
  margin: field.number(s.margin, 0, {
    min: 0,
    max: 50,
    step: 1,
    unit: s.millimetres,
    help: s.marginHelp,
    when: (values) => values.pageSize !== 'image',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
