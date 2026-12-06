import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  minWords: field.number(s.minWords, 3, { min: 2, max: 6, step: 1, unit: s.wordsUnit }),
  maxWords: field.number(s.maxWords, 6, { min: 2, max: 6, step: 1, unit: s.wordsUnit }),
  minCount: field.number(s.minCount, 2, { min: 2, max: 100, step: 1, unit: s.timesUnit }),
  includeCommon: field.toggle(s.includeCommon),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
