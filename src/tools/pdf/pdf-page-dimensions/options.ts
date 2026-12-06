import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  boxUnit: field.segmented(s.boxUnit, { pt: s.points, mm: s.millimetres, in: s.inches }, 'pt'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
