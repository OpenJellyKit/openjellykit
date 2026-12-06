import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.view, { full: s.viewFull, type: s.viewType }, 'full'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
