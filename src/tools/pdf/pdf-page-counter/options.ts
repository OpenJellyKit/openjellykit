import type { Fields, FieldValues } from '@/lib/fields';

/** No options: the tool counts what it is given. Kept so a preset could be declared. */
export const fields = {} satisfies Fields;

export type Options = FieldValues<typeof fields>;
