import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const hasText = (value: unknown) => typeof value === 'string' && value.trim() !== '';

export const fields = {
  trim: field.toggle(s.trim, true),
  collapseSpaces: field.toggle(s.collapseSpaces, false),
  removeEmptyRows: field.toggle(s.removeEmptyRows, true),
  removeDuplicates: field.toggle(s.removeDuplicates, false),
  dropColumns: field.text(s.dropColumns, '', { help: s.columnsHelp }),
  renameColumns: field.text(s.renameColumns, '', {
    multiline: true,
    placeholder: s.renamePlaceholder,
    help: s.renameHelp,
    when: (values) => values.header === true,
  }),
  splitColumn: field.text(s.splitColumn, ''),
  splitOn: field.select(
    s.splitOn,
    {
      space: s.space,
      comma: s.comma,
      semicolon: s.semicolon,
      hyphen: s.hyphen,
      slash: s.slash,
      pipe: s.pipe,
    },
    'space',
    { when: (values) => hasText(values.splitColumn) },
  ),
  splitParts: field.number(s.splitParts, 2, {
    min: 2,
    max: 10,
    step: 1,
    when: (values) => hasText(values.splitColumn),
  }),
  textCase: field.select(
    s.textCase,
    { keep: s.caseKeep, upper: s.caseUpper, lower: s.caseLower, title: s.caseTitle },
    'keep',
  ),
  caseColumns: field.text(s.caseColumns, '', {
    placeholder: s.allColumns,
    when: (values) => values.textCase !== 'keep',
  }),
  numberColumns: field.text(s.numberColumns, '', { help: s.numberHelp }),
  decimalMark: field.segmented(s.decimalMark, { dot: s.decimalDot, comma: s.decimalComma }, 'dot', {
    when: (values) => hasText(values.numberColumns),
  }),
  fillEmpty: field.text(s.fillEmpty, '', { placeholder: s.fillPlaceholder }),
  header: field.toggle(s.header, true),
  delimiter: field.select(
    s.delimiter,
    { auto: s.detect, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
