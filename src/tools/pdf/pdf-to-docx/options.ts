import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  headings: field.toggle(s.headings, true, { help: s.headingsHelp }),
  pageBreaks: field.toggle(s.pageBreaks, true, { help: s.pageBreaksHelp }),
  images: field.toggle(s.images, true, { help: s.imagesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
