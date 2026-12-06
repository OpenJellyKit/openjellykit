import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_BLANKS_EACH = 20;
export const MAX_INTERVAL = 1000;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(
    s.mode,
    { every: s.every, after: s.after, before: s.before, pad: s.pad },
    'every',
  ),
  interval: field.number(s.interval, 1, {
    min: 1,
    max: MAX_INTERVAL,
    step: 1,
    unit: s.intervalUnit,
    when: (values) => values.mode === 'every',
  }),
  pages: field.text(s.pages, '1', {
    mono: true,
    maxLength: 2000,
    placeholder: '1, 4-6',
    help: s.pagesHelp,
    when: (values) => values.mode === 'after' || values.mode === 'before',
  }),
  count: field.number(s.count, 1, {
    min: 1,
    max: MAX_BLANKS_EACH,
    step: 1,
    when: (values) => values.mode !== 'pad',
  }),
  padTo: field.segmented(s.padTo, { '2': s.padTwo, '4': s.padFour }, '2', {
    when: (values) => values.mode === 'pad',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
