import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const MAX_COPIES = 100;
export const MAX_SKIP = 199;

const custom = (values: Record<string, unknown>) => values.sheet === 'custom';
const csv = (values: Record<string, unknown>) => values.source === 'csv';

export const fields = {
  sheet: field.select(
    s.sheet,
    {
      'letter-3x10': s.letter3x10,
      'letter-2x10': s.letter2x10,
      'letter-2x7': s.letter2x7,
      'letter-2x5': s.letter2x5,
      'letter-2x3': s.letter2x3,
      'letter-4x20': s.letter4x20,
      'a4-3x7': s.a43x7,
      'a4-3x8': s.a43x8,
      'a4-2x7': s.a42x7,
      'a4-2x4': s.a42x4,
      'a4-4x10': s.a44x10,
      custom: s.custom,
    },
    'letter-3x10',
    { help: s.sheetHelp },
  ),
  paper: field.segmented(s.paper, { a4: s.a4, letter: s.letter }, 'a4', { when: custom }),
  columns: field.number(s.columns, 3, { min: 1, max: 10, step: 1, when: custom }),
  rows: field.number(s.rows, 7, { min: 1, max: 40, step: 1, when: custom }),
  labelWidth: field.number(s.labelWidth, 63.5, { min: 5, step: 0.1, unit: s.mm, when: custom }),
  labelHeight: field.number(s.labelHeight, 38.1, { min: 5, step: 0.1, unit: s.mm, when: custom }),
  gapX: field.number(s.gapX, 2.5, { min: 0, step: 0.1, unit: s.mm, when: custom }),
  gapY: field.number(s.gapY, 0, { min: 0, step: 0.1, unit: s.mm, when: custom }),
  source: field.segmented(s.source, { csv: s.csv, blocks: s.blocks }, 'csv'),
  header: field.toggle(s.header, true, { when: csv }),
  layout: field.text(s.layout, '', {
    multiline: true,
    mono: true,
    placeholder: s.layoutPlaceholder,
    maxLength: 2000,
    help: s.layoutHelp,
    when: csv,
  }),
  fontSize: field.number(s.fontSize, 10, {
    min: 6,
    max: 28,
    step: 0.5,
    unit: s.pt,
    help: s.fontHelp,
  }),
  align: field.segmented(s.align, { left: s.left, center: s.center }, 'left'),
  copies: field.number(s.copies, 1, { min: 1, max: MAX_COPIES, step: 1 }),
  skip: field.number(s.skip, 0, { min: 0, max: MAX_SKIP, step: 1, help: s.skipHelp }),
  outlines: field.toggle(s.outlines, false, { help: s.outlinesHelp }),
  offsetX: field.number(s.offsetX, 0, { min: -20, max: 20, step: 0.5, unit: s.mm }),
  offsetY: field.number(s.offsetY, 0, {
    min: -20,
    max: 20,
    step: 0.5,
    unit: s.mm,
    help: s.offsetHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
