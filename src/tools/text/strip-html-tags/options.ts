import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  keepBreaks: field.toggle(s.keepBreaks, true, { help: s.keepBreaksHelp }),
  keepLinks: field.toggle(s.keepLinks, false, { help: s.keepLinksHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
