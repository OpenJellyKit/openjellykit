import type { Fields, FieldValues } from '@/lib/fields';

/** No options: everything the tool knows to be metadata is removed. */
export const fields = {} satisfies Fields;

export type Options = FieldValues<typeof fields>;
