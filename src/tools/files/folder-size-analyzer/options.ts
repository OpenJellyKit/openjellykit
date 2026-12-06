import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.view, { size: s.viewSize, types: s.viewTypes }, 'size'),
  sort: field.select(s.sort, { size: s.sortSize, count: s.sortCount, name: s.sortName }, 'size'),
  top: field.select(s.top, { '25': '25', '100': '100', '500': '500' }, '25'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
