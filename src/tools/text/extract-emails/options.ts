import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  find: field.segmented(s.find, { emails: s.findEmails, urls: s.findUrls }, 'emails'),
  unique: field.toggle(s.unique, true),
  order: field.segmented(
    s.order,
    { sorted: s.orderSorted, appearance: s.orderAppearance },
    'sorted',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
