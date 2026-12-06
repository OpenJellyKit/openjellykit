import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  type: field.select(
    s.type,
    {
      feature: s.feature,
      bugfix: s.bugfix,
      hotfix: s.hotfix,
      release: s.release,
      chore: s.chore,
      docs: s.docs,
      refactor: s.refactor,
      test: s.test,
      none: s.noPrefix,
    },
    'feature',
  ),
  ticket: field.text(s.ticket, s.sampleTicket, {
    mono: true,
    maxLength: 60,
    placeholder: s.ticketPlaceholder,
    help: s.ticketHelp,
  }),
  description: field.text(s.description, s.sampleDescription, {
    maxLength: 300,
    placeholder: s.descriptionPlaceholder,
  }),
  separator: field.segmented(s.wordSeparator, { '-': s.hyphen, _: s.underscore }, '-'),
  lowercase: field.toggle(s.lowercase, false),
  maxLength: field.number(s.maxLength, 60, { min: 10, max: 200, step: 1, unit: s.characters }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
