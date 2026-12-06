import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  direction: field.segmented(s.direction, { straighten: s.straighten, curl: s.curl }, 'straighten'),
  quotes: field.toggle(s.quotes, true),
  dashes: field.toggle(s.dashes, true),
  ellipses: field.toggle(s.ellipses, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
