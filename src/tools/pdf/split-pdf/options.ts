import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(
    s.split,
    { ranges: s.byPageRange, each: s.everyPage, chunks: s.everyNPages },
    'ranges',
  ),
  ranges: field.text(s.pages, '1', {
    mono: true,
    placeholder: '1-3, 7, 10-',
    help: s.eachCommaSeparatedGroup,
    when: (values) => values.mode === 'ranges',
  }),
  combine: field.toggle(s.oneFileWithAll, false, {
    when: (values) => values.mode === 'ranges',
  }),
  chunkSize: field.number(s.pagesPerFile, 2, {
    min: 1,
    max: 1000,
    step: 1,
    when: (values) => values.mode === 'chunks',
  }),
} satisfies Fields;
