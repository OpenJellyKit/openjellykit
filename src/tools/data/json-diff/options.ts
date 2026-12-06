import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  arrays: field.segmented(s.arrays, { match: s.matchItems, index: s.byPosition }, 'match', {
    help: s.arraysHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
