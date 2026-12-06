import { PAPER_SIZES } from '@/engines/paper-size';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const paperName = (id: string) => PAPER_SIZES.find((size) => size.id === id)?.name ?? id;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  sheets: field.select(
    s.sheets,
    { all: s.allSheets, first: s.firstSheet, chosen: s.chosenSheets },
    'all',
  ),
  sheetList: field.text(s.sheetList, '', {
    placeholder: s.sheetListPlaceholder,
    help: s.sheetListHelp,
    maxLength: 500,
    when: (values) => values.sheets === 'chosen',
  }),
  headerRows: field.select(
    s.headerRows,
    { '0': s.none, '1': '1', '2': '2', '3': '3', '4': '4', '5': '5' },
    '1',
    { help: s.headerRowsHelp },
  ),
  paper: field.select(
    s.paper,
    {
      a4: paperName('a4'),
      letter: paperName('letter'),
      legal: paperName('legal'),
      a3: paperName('a3'),
      a5: paperName('a5'),
    },
    'a4',
  ),
  orientation: field.segmented(
    s.orientation,
    { auto: s.auto, portrait: s.portrait, landscape: s.landscape },
    'auto',
    { help: s.orientationHelp },
  ),
  fit: field.select(s.fit, { shrink: s.fitShrink, split: s.fitSplit }, 'shrink', {
    help: s.fitHelp,
  }),
  labelColumns: field.select(s.labelColumns, { '0': s.none, '1': '1', '2': '2', '3': '3' }, '1', {
    help: s.labelColumnsHelp,
  }),
  fontSize: field.number(s.fontSize, 9, { min: 6, max: 16, step: 0.5, unit: s.pt }),
  margin: field.number(s.margin, 10, { min: 5, max: 30, step: 1, unit: s.mm }),
  grid: field.toggle(s.grid, true),
  zebra: field.toggle(s.zebra, false),
  pageNumbers: field.toggle(s.pageNumbers, true),
  includeHidden: field.toggle(s.includeHidden, false),
  delimiter: field.select(
    s.delimiter,
    { auto: s.detect, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
    { help: s.delimiterHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
