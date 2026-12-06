import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_COPIES = 100;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  pages: field.text(s.pages, '1', {
    mono: true,
    maxLength: 2000,
    placeholder: '1, 4-6',
    help: s.pagesHelp,
  }),
  copies: field.number(s.copies, 1, { min: 1, max: MAX_COPIES, step: 1 }),
  placement: field.segmented(s.placement, { after: s.after, end: s.end }, 'after'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
