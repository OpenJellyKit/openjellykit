import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  format: field.segmented(s.format, { markdown: s.markdown, html: s.html }, 'markdown'),
  images: field.segmented(s.images, { separate: s.separate, omit: s.omit }, 'separate', {
    help: s.imagesHelp,
  }),
  headingStyle: field.segmented(s.headingStyle, { atx: s.atx, setext: s.setext }, 'atx', {
    when: (values) => values.format === 'markdown',
  }),
  gfm: field.toggle(s.gfm, true, {
    help: s.gfmHelp,
    when: (values) => values.format === 'markdown',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
