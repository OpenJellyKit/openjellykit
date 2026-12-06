import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/**
 * The tool's options: only what applies to any photo. The EXIF fields themselves are the photo's
 * content, read from each file, and are not kept in the address.
 */
export const fields = {
  keepOrientation: field.toggle(s.keepOrientation, true, { help: s.keepOrientationHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
