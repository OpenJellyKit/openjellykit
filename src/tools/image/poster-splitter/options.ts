import { PAPER_SIZES } from '@/engines/paper-size';
import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const paperName = (id: string) => PAPER_SIZES.find((size) => size.id === id)?.name ?? id;

export const MAX_ACROSS = 30;
export const MIN_WIDTH_MM = 50;
export const MAX_WIDTH_MM = 10_000;

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  paper: field.select(
    s.paper,
    {
      a4: paperName('a4'),
      letter: paperName('letter'),
      a3: paperName('a3'),
      legal: paperName('legal'),
      tabloid: paperName('tabloid'),
      a5: paperName('a5'),
    },
    'a4',
  ),
  orientation: field.segmented(
    s.orientation,
    { auto: s.fewestSheets, portrait: s.portrait, landscape: s.landscape },
    'auto',
  ),
  sizeBy: field.segmented(s.sizeBy, { across: s.sheetsAcross, width: s.posterWidth }, 'across'),
  across: field.number(s.across, 3, {
    min: 1,
    max: MAX_ACROSS,
    step: 1,
    when: (values) => values.sizeBy === 'across',
  }),
  widthMm: field.number(s.widthMm, 1000, {
    min: MIN_WIDTH_MM,
    max: MAX_WIDTH_MM,
    step: 10,
    unit: s.mm,
    when: (values) => values.sizeBy === 'width',
  }),
  margin: field.number(s.margin, 10, {
    min: 0,
    max: 30,
    step: 1,
    unit: s.mm,
    help: s.marginHelp,
  }),
  overlap: field.number(s.overlap, 10, {
    min: 0,
    max: 50,
    step: 1,
    unit: s.mm,
    help: s.overlapHelp,
  }),
  cutMarks: field.toggle(s.cutMarks, true),
  labels: field.toggle(s.labels, true),
  guide: field.toggle(s.guide, true, { help: s.guideHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
