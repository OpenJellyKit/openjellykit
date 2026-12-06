import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  order: field.segmented(
    s.order,
    { alpha: s.alpha, natural: s.natural, strict: s.strict },
    'alpha',
    { help: s.orderHelp },
  ),
  descending: field.toggle(s.descending, false),
  indent: field.segmented(
    s.indent,
    { '2': s.n2Spaces, '4': s.n4Spaces, tab: s.tabs, min: s.minify },
    '2',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
