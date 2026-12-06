import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  headingStyle: field.segmented(s.headingStyle, { atx: s.atx, setext: s.setext }, 'atx', {
    help: s.headingHelp,
  }),
  bullet: field.segmented(s.bullet, { '-': '-', '*': '*', '+': '+' }, '-'),
  images: field.segmented(s.images, { keep: s.keepImages, drop: s.dropImages }, 'keep'),
  gfm: field.toggle(s.gfm, true, { help: s.gfmHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
