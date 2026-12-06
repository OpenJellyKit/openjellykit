import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/**
 * The tool's options. Kept here, free of React, so a preset route can be
 * checked against them. `source` only chooses the sample and the words around
 * the drop zone: the file's content decides how it is read.
 */
export const fields = {
  source: field.segmented(s.source, { email: s.sourceEmail, outlook: s.sourceOutlook }, 'email'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
