import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** Zone ids, comma separated: the list lives in the page address so a board can be shared. */
export const fields = {
  zones: field.text(s.zones, code`Europe/London,America/New_York,Asia/Tokyo,Australia/Sydney`, {
    mono: true,
    maxLength: 2000,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
