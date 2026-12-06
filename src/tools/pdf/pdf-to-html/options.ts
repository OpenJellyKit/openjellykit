import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  headings: field.toggle(s.headings, true, { help: s.headingsHelp }),
  pageBreaks: field.toggle(s.pageBreaks, false, { help: s.pageBreaksHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
