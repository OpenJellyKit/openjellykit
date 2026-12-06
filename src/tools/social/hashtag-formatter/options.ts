import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  letterCase: field.segmented(
    s.letterCase,
    { camel: s.camelCase, lower: s.lowercase, keep: s.asTyped },
    'camel',
  ),
  order: field.select(
    s.order,
    { input: s.inputOrder, alpha: s.alphabetical, length: s.shortestFirst },
    'input',
  ),
  maxCount: field.number(s.maxCount, 30, { min: 0, max: 1000, step: 1, help: s.maxCountHelp }),
  separator: field.segmented(s.separator, { space: s.spaces, line: s.newLines }, 'space'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
