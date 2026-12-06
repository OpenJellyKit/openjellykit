import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  order: field.segmented(
    s.order,
    { frequency: s.mostMentioned, appearance: s.firstSeen, alpha: s.alphabetical },
    'frequency',
  ),
  counts: field.toggle(s.showCounts, true, { help: s.showCountsHelp }),
  mergeCase: field.toggle(s.mergeCase, true, { help: s.mergeCaseHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
