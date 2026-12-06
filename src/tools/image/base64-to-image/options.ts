import type { Fields, FieldValues } from '@/lib/fields';

/** This tool has no options; the empty set still lets a preset of it be declared. */
export const fields = {} satisfies Fields;

export type Options = FieldValues<typeof fields>;
