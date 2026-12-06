import { field, type Fields } from '@/lib/fields';
import { CASE_LABELS } from './logic';
import { s } from './strings';

export const fields = {
  style: field.select(s.convertTo, CASE_LABELS, 'title'),
} satisfies Fields;
