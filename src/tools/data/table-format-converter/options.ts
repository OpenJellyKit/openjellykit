import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  from: field.select(
    s.from,
    {
      auto: s.auto,
      csv: s.csv,
      tsv: s.tsv,
      markdown: s.markdown,
      html: s.html,
      json: s.json,
      latex: s.latex,
      ascii: s.ascii,
    },
    'auto',
  ),
  to: field.select(
    s.to,
    {
      markdown: s.markdown,
      csv: s.csv,
      tsv: s.tsv,
      html: s.html,
      json: s.json,
      latex: s.latex,
      ascii: s.ascii,
      box: s.box,
    },
    'markdown',
  ),
  header: field.toggle(s.header, true, { help: s.headerHelp }),
  jsonShape: field.segmented(s.jsonShape, { objects: s.objects, arrays: s.arrays }, 'objects', {
    when: (values) => values.to === 'json',
  }),
  pad: field.toggle(s.pad, true, { when: (values) => values.to === 'markdown' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
