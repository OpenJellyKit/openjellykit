import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_PADDING = 64;

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  layout: field.select(
    s.layout,
    { packed: s.layoutPacked, row: s.layoutRow, column: s.layoutColumn, grid: s.layoutGrid },
    'packed',
    { help: s.layoutHelp },
  ),
  padding: field.number(s.padding, 2, {
    min: 0,
    max: MAX_PADDING,
    step: 1,
    unit: s.px,
    help: s.paddingHelp,
  }),
  powerOfTwo: field.toggle(s.powerOfTwo, false, { help: s.powerOfTwoHelp }),
  prefix: field.text(s.prefix, 'sprite', { mono: true, maxLength: 40, help: s.prefixHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
