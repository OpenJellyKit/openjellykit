import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(s.view, { xml: s.viewXml, json: s.viewJson }, 'xml'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
