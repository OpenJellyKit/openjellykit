import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  degrees: field.slider(s.angle, 90, { min: -180, max: 180, step: 1, unit: '°' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
