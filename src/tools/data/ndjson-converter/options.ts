import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  to: field.segmented(s.to, { json: s.json, ndjson: s.ndjson }, 'json'),
  layout: field.segmented(
    s.layout,
    { lines: s.lines, '2': s.twoSpaces, '4': s.fourSpaces, min: s.minify },
    'lines',
    { help: s.layoutHelp, when: (values) => values.to === 'json' },
  ),
  invalid: field.segmented(s.invalid, { stop: s.stop, skip: s.skip }, 'stop'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
