import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  indent: field.segmented(
    s.indent,
    { '2': s.n2Spaces, '4': s.n4Spaces, tab: s.tabs, min: s.minify },
    '2',
  ),
  sortKeys: field.toggle(s.sortKeys),
} satisfies Fields;
