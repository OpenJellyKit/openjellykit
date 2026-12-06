import { PAPER_SIZES } from '@/engines/paper-size';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const paperName = (id: string) => PAPER_SIZES.find((size) => size.id === id)?.name ?? id;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  pageSize: field.select(
    s.pageSize,
    {
      a4: paperName('a4'),
      letter: paperName('letter'),
      legal: paperName('legal'),
      a5: paperName('a5'),
      a3: paperName('a3'),
      image: s.sameAsImage,
    },
    'a4',
  ),
  orientation: field.segmented(
    s.orientation,
    { auto: s.auto, portrait: s.portrait, landscape: s.landscape },
    'auto',
    { when: (values) => values.pageSize !== 'image' },
  ),
  perPage: field.select(s.perPage, { '1': '1', '2': '2', '4': '4', '6': '6', '9': '9' }, '1', {
    when: (values) => values.pageSize !== 'image',
  }),
  fit: field.segmented(s.fit, { fit: s.fitWhole, fill: s.fillPage }, 'fit', {
    help: s.fitHelp,
    when: (values) => values.pageSize !== 'image',
  }),
  margin: field.number(s.margin, 10, { min: 0, max: 50, step: 1, unit: s.mm, help: s.marginHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
