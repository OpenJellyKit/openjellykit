import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  goal: field.segmented(s.goal, { search: s.goalSearch, social: s.goalSocial }, 'search', {
    help: s.goalHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
