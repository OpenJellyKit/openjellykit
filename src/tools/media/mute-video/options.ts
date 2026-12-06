import { type Fields, type FieldValues } from '@/lib/fields';

/** No options: removing the sound is one choice. Kept so that a preset could be declared. */
export const fields = {} satisfies Fields;

export type Options = FieldValues<typeof fields>;
