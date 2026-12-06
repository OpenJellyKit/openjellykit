import { PAPER_SIZES } from '@/engines/paper-size';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const paperName = (id: string) => PAPER_SIZES.find((size) => size.id === id)?.name ?? id;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  format: field.select(s.format, { text: s.plainText, markdown: s.markdown, html: s.html }, 'text'),
  paper: field.select(
    s.paper,
    {
      a4: paperName('a4'),
      letter: paperName('letter'),
      legal: paperName('legal'),
      a5: paperName('a5'),
      a3: paperName('a3'),
    },
    'a4',
  ),
  orientation: field.segmented(
    s.orientation,
    { portrait: s.portrait, landscape: s.landscape },
    'portrait',
  ),
  margin: field.number(s.margin, 20, { min: 5, max: 50, step: 1, unit: s.mm }),
  fontSize: field.number(s.fontSize, 11, { min: 6, max: 36, step: 0.5, unit: s.pt }),
  lineHeight: field.number(s.lineHeight, 1.4, { min: 1, max: 3, step: 0.1 }),
  font: field.segmented(
    s.font,
    { proportional: s.proportional, monospace: s.monospace },
    'proportional',
    { help: s.fontHelp, when: (values) => values.format === 'text' },
  ),
  lineBreaks: field.segmented(s.lineBreaks, { keep: s.keepBreaks, join: s.joinLines }, 'keep', {
    help: s.lineBreaksHelp,
    when: (values) => values.format === 'text',
  }),
  pageNumbers: field.select(
    s.pageNumbers,
    { none: s.noNumbers, number: s.numberOnly, 'number-of-total': s.numberOfTotal },
    'none',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
