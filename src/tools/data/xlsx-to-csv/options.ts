import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  sheets: field.segmented(
    s.sheets,
    { all: s.allSheets, first: s.firstSheet, named: s.chosenSheet },
    'all',
  ),
  sheet: field.text(s.sheet, '', {
    placeholder: s.sheetPlaceholder,
    help: s.sheetHelp,
    maxLength: 64,
    when: (values) => values.sheets === 'named',
  }),
  includeHidden: field.toggle(s.includeHidden, false, {
    when: (values) => values.sheets === 'all',
  }),
  delimiter: field.select(
    s.delimiter,
    { comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'comma',
  ),
  values: field.segmented(s.values, { shown: s.shown, raw: s.raw }, 'shown', {
    help: s.valuesHelp,
  }),
  encoding: field.select(
    s.encoding,
    { utf8: s.utf8, utf8bom: s.utf8Bom, utf16le: s.utf16 },
    'utf8',
  ),
  lineEnding: field.segmented(s.lineEnding, { lf: s.lf, crlf: s.crlf }, 'lf'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
