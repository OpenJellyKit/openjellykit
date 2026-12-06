import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  keepOrientation: field.toggle(s.keepOrientation, true, { help: s.keepOrientationHelp }),
  keepColorProfile: field.toggle(s.keepColorProfile, true, { help: s.keepColorProfileHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
