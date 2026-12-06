import { type Fields, type FieldValues } from '@/lib/fields';

/**
 * No options: what the tool edits are the tags of the file that is open, which
 * are the person's own content and never belong in the address. Kept so that a
 * preset of this tool can still be declared.
 */
export const fields = {} satisfies Fields;

export type Options = FieldValues<typeof fields>;
