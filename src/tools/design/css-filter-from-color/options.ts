import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  color: field.color(s.color, '#0b7c78'),
  attempt: field.number(s.attempt, 1, { min: 1, max: 999, step: 1, help: s.attemptHelp }),
  fromAnyColor: field.toggle(s.fromAnyColor, false, { help: s.fromAnyColorHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
