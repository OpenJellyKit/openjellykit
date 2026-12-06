import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.segmented(s.format, { csv: s.csv, tsv: s.tsv, json: s.json }, 'csv'),
  which: field.segmented(s.which, { all: s.all, one: s.one }, 'all'),
  table: field.number(s.tableNumber, 1, {
    min: 1,
    max: 10000,
    step: 1,
    when: (values) => values.which === 'one',
  }),
  spans: field.segmented(s.spans, { repeat: s.repeat, blank: s.blank }, 'repeat', {
    help: s.spansHelp,
  }),
  jsonShape: field.segmented(s.jsonShape, { objects: s.objects, arrays: s.arrays }, 'objects', {
    when: (values) => values.format === 'json',
  }),
  header: field.toggle(s.header, true, {
    help: s.headerHelp,
    when: (values) => values.format === 'json' && values.jsonShape === 'objects',
  }),
  nested: field.toggle(s.nested, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
