import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  joinLines: field.toggle(s.joinLinesIntoParagraphs, false, {
    help: s.removesTheLineBreaks,
  }),
} satisfies Fields;
