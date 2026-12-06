import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  angle: field.segmented(s.angle, { deg: s.degrees, rad: s.radians }, 'deg'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type AngleUnit = Options['angle'];
