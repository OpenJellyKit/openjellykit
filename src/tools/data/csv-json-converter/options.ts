import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  direction: field.segmented(
    s.direction,
    { 'csv-to-json': s.csvToJson, 'json-to-csv': s.jsonToCsv },
    'csv-to-json',
  ),
  delimiter: field.select(
    s.delimiter,
    {
      auto: s.delimiterAuto,
      comma: s.delimiterComma,
      semicolon: s.delimiterSemicolon,
      tab: s.delimiterTab,
      pipe: s.delimiterPipe,
    },
    'auto',
  ),
  header: field.toggle(s.header, true),
  detectTypes: field.toggle(s.detectTypes, false, {
    when: (values) => values.direction === 'csv-to-json',
  }),
  escapeFormulas: field.toggle(s.escapeFormulas, true, {
    when: (values) => values.direction === 'json-to-csv',
    help: s.escapeFormulasHelp,
  }),
} satisfies Fields;

export type CsvJsonOptions = FieldValues<typeof fields>;
