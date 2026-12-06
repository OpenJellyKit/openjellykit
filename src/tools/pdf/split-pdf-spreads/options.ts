import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  order: field.segmented(s.order, { ltr: s.leftToRight, rtl: s.rightToLeft }, 'ltr', {
    help: s.orderHelp,
  }),
  which: field.segmented(s.which, { wide: s.wideOnly, all: s.every }, 'wide', {
    help: s.whichHelp,
  }),
  cut: field.slider(s.cut, 50, { min: 10, max: 90, step: 1, unit: '%' }, { help: s.cutHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
