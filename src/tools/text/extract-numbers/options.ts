import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  separators: field.segmented(
    s.separators,
    { comma: s.commaThousands, period: s.periodThousands, none: s.plain },
    'comma',
    { help: s.separatorsHelp },
  ),
  negatives: field.toggle(s.negatives, true, { help: s.negativesHelp }),
  order: field.segmented(
    s.order,
    { appearance: s.asFound, ascending: s.ascending, descending: s.descending },
    'appearance',
  ),
  unique: field.toggle(s.unique, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
