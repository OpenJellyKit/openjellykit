import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  readingWpm: field.number(s.readingWpm, 230, {
    min: 50,
    max: 1000,
    step: 10,
    unit: s.wordsPerMinuteUnit,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
