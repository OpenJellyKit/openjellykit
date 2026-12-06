import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  gfm: field.toggle(s.gfm, true, { help: s.gfmHelp }),
  breaks: field.toggle(s.breaks, false),
  output: field.segmented(s.output, { fragment: s.fragment, document: s.document }, 'fragment'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
