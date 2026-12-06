import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  maxCount: field.number(s.maxCount, 10, { min: 1, max: 30, step: 1 }),
  letterCase: field.segmented(s.letterCase, { camel: s.camelCase, lower: s.lowercase }, 'camel'),
  phrases: field.toggle(s.phrases, true, { help: s.phrasesHelp }),
  separator: field.segmented(s.separator, { space: s.spaces, line: s.newLines }, 'space'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
