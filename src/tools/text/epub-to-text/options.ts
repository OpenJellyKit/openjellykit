import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  format: field.segmented(s.format, { text: s.plainText, markdown: s.markdown }, 'text'),
  split: field.segmented(s.split, { book: s.oneFile, chapters: s.perChapter }, 'book', {
    help: s.splitHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
