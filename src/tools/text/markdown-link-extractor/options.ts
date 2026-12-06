import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  show: field.segmented(
    s.show,
    { all: s.showAll, links: s.showLinks, images: s.showImages },
    'all',
  ),
  unique: field.toggle(s.unique, false, { help: s.uniqueHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
