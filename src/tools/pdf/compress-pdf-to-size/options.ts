import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The largest target the field takes, in KB of 1024 bytes: 2 GB, more than any file this tool reads. */
export const MAX_TARGET_KB = 2 * 1024 * 1024;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  targetKb: field.number(s.targetKb, 1024, {
    min: 1,
    max: MAX_TARGET_KB,
    step: 1,
    unit: 'KB',
    help: s.targetKbHelp,
  }),
  pictures: field.toggle(s.allowPictures, false, { help: s.allowPicturesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
