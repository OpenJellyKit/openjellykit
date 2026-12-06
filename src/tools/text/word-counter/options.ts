import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  includeCommon: field.toggle(s.includeCommonWordsIn),
} satisfies Fields;
