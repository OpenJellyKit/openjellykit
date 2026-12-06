import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MIN_COLUMNS = 10;
export const MAX_COLUMNS = 240;

export const fields = {
  style: field.segmented(s.style, { ascii: s.characters, blocks: s.blocks, html: s.html }, 'ascii'),
  columns: field.slider(
    s.columns,
    100,
    { min: MIN_COLUMNS, max: MAX_COLUMNS, step: 1, unit: s.columnsUnit },
    { help: s.columnsHelp },
  ),
  invert: field.toggle(s.invert, false, { help: s.invertHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
