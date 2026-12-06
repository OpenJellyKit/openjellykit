import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  level: field.number(s.level, 1, { min: 1, max: 9, step: 1, help: s.levelHelp }),
  front: field.toggle(s.front, true, { help: s.frontHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
