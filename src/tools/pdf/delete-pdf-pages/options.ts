import type { Fields, FieldValues } from '@/lib/fields';

/**
 * This tool has no options: what it does is chosen page by page in the grid.
 * The empty set is declared so that a preset of the tool can still be checked.
 */
export const fields = {} satisfies Fields;

export type Options = FieldValues<typeof fields>;
