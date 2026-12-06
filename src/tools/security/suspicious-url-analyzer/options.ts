import type { Fields, FieldValues } from '@/lib/fields';

/** The tool has no options; the empty table lets a preset of it still be declared. */
export const fields = {} satisfies Fields;

export type Options = FieldValues<typeof fields>;
