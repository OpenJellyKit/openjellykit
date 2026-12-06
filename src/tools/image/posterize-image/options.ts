import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  levels: field.slider(s.levels, 4, { min: 2, max: 16, step: 1 }, { help: s.levelsHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
