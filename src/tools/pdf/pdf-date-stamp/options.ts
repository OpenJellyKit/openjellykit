import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  source: field.segmented(s.source, { today: s.today, chosen: s.chosen }, 'today'),
  date: field.text(s.date, '', {
    mono: true,
    maxLength: 40,
    placeholder: s.datePlaceholder,
    help: s.dateHelp,
    when: (values) => values.source === 'chosen',
  }),
  format: field.select(
    s.format,
    {
      long: s.formatLong,
      'long-us': s.formatLongUs,
      short: s.formatShort,
      iso: s.formatIso,
      'dmy-slash': s.formatDmySlash,
      'mdy-slash': s.formatMdySlash,
      'dmy-dot': s.formatDmyDot,
    },
    'long',
  ),
  before: field.text(s.before, '', {
    maxLength: 120,
    placeholder: s.beforePlaceholder,
    help: s.beforeHelp,
  }),
  position: field.select(
    s.position,
    {
      'top-left': s.topLeft,
      'top-center': s.topCenter,
      'top-right': s.topRight,
      'middle-left': s.middleLeft,
      center: s.center,
      'middle-right': s.middleRight,
      'bottom-left': s.bottomLeft,
      'bottom-center': s.bottomCenter,
      'bottom-right': s.bottomRight,
    },
    'top-right',
  ),
  fontSize: field.number(s.fontSize, 12, { min: 5, max: 72, step: 0.5, unit: s.pt }),
  color: field.color(s.color, '#b3261e'),
  bold: field.toggle(s.bold, true),
  margin: field.number(s.margin, 12, { min: 2, max: 80, step: 1, unit: s.mm }),
  select: field.segmented(s.select, { all: s.all, first: s.first, list: s.list }, 'all'),
  pages: field.text(s.pageList, '1', {
    mono: true,
    maxLength: 2000,
    placeholder: '1, 4-6',
    help: s.pageListHelp,
    when: (values) => values.select === 'list',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
