import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  values: field.segmented(s.values, { shown: s.shown, raw: s.raw }, 'shown', {
    help: s.valuesHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
