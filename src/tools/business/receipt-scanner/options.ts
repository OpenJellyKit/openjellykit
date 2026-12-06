import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  dateOrder: field.segmented(
    s.dateOrder,
    { auto: s.dateOrderAuto, dmy: s.dateOrderDayFirst, mdy: s.dateOrderMonthFirst },
    'auto',
    { help: s.dateOrderHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type DateOrder = Options['dateOrder'];
