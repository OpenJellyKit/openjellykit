import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.view, { split: s.split, write: s.write, preview: s.preview }, 'split'),
  gfm: field.toggle(s.gfm, true, { help: s.gfmHelp }),
  breaks: field.toggle(s.breaks, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
