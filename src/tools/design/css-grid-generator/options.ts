import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

const gap = { min: 0, max: 96, step: 1, unit: s.px };

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  columns: field.text(s.columns, code`220px 1fr 1fr`, {
    mono: true,
    maxLength: 300,
    help: s.columnsHelp,
  }),
  rows: field.text(s.rows, code`auto 1fr auto`, { mono: true, maxLength: 300, help: s.rowsHelp }),
  columnGap: field.slider(s.columnGap, 16, gap),
  rowGap: field.slider(s.rowGap, 16, gap),
  areas: field.text(s.areas, s.sampleAreas, {
    mono: true,
    multiline: true,
    maxLength: 4000,
    help: s.areasHelp,
  }),
  selector: field.text(s.selector, code`layout`, {
    mono: true,
    maxLength: 60,
    help: s.selectorHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
