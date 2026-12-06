import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  headings: field.toggle(s.headings, true, { help: s.headingsHelp }),
  lists: field.toggle(s.lists, true, { help: s.listsHelp }),
  pageBreaks: field.toggle(s.pageBreaks, false, { help: s.pageBreaksHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
