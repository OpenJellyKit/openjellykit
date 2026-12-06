import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.view, { table: s.table, json: s.json }, 'table'),
  plusAsSpace: field.toggle(s.plusAsSpace, true, { help: s.plusAsSpaceHelp }),
} satisfies Fields;

export type ParserOptions = FieldValues<typeof fields>;
