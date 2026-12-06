import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const slot = (label: string, initial = '') =>
  field.text(label, initial, { maxLength: 300, placeholder: s.headerPlaceholder });

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  headerLeft: slot(s.headerLeft),
  headerCenter: slot(s.headerCenter),
  headerRight: slot(s.headerRight),
  footerLeft: slot(s.footerLeft),
  footerCenter: field.text(s.footerCenter, s.defaultFooter, {
    maxLength: 300,
    placeholder: s.headerPlaceholder,
    help: s.tokensHelp,
  }),
  footerRight: slot(s.footerRight),
  fontSize: field.number(s.fontSize, 10, { min: 5, max: 48, step: 0.5, unit: s.pt }),
  color: field.color(s.color, '#333333'),
  bold: field.toggle(s.bold),
  margin: field.number(s.margin, 10, { min: 2, max: 60, step: 1, unit: s.mm }),
  firstNumber: field.number(s.firstNumber, 1, {
    min: 0,
    max: 999_999,
    step: 1,
    help: s.firstNumberHelp,
  }),
  dateFormat: field.select(
    s.dateFormat,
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
  select: field.segmented(s.select, { all: s.all, list: s.list, odd: s.odd, even: s.even }, 'all'),
  pages: field.text(s.pageList, '2-', {
    mono: true,
    maxLength: 2000,
    placeholder: '2-',
    help: s.pageListHelp,
    when: (values) => values.select === 'list',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
