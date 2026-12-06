import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  find: field.text(s.find, '', { placeholder: s.findPlaceholder, mono: true, maxLength: 500 }),
  replace: field.text(s.replace, '', {
    placeholder: s.replacePlaceholder,
    mono: true,
    maxLength: 500,
  }),
  useRegex: field.toggle(s.useRegex, false, { help: s.useRegexHelp }),
  matchCase: field.toggle(s.matchCase, false),
  prefix: field.text(s.prefix, '', { maxLength: 200 }),
  suffix: field.text(s.suffix, '', { maxLength: 200 }),
  letterCase: field.select(
    s.letterCase,
    { keep: s.caseKeep, lower: s.caseLower, upper: s.caseUpper },
    'keep',
  ),
  numbering: field.select(
    s.numbering,
    {
      none: s.numberNone,
      before: s.numberBefore,
      after: s.numberAfter,
      replace: s.numberReplace,
    },
    'none',
  ),
  start: field.number(s.start, 1, {
    min: 0,
    max: 999_999_999,
    step: 1,
    when: (v) => v.numbering !== 'none',
  }),
  digits: field.number(s.digits, 3, {
    min: 1,
    max: 10,
    step: 1,
    when: (v) => v.numbering !== 'none',
  }),
  order: field.select(
    s.order,
    { added: s.orderAdded, name: s.orderName, modified: s.orderModified },
    'added',
    { when: (v) => v.numbering !== 'none' },
  ),
  date: field.select(
    s.date,
    { none: s.dateNone, before: s.dateBefore, after: s.dateAfter },
    'none',
  ),
  dateSource: field.select(
    s.dateSource,
    { modified: s.dateModified, today: s.dateToday },
    'modified',
    { when: (v) => v.date !== 'none' },
  ),
  dateFormat: field.select(
    s.dateFormat,
    {
      ymd: '2025-04-14',
      compact: '20250414',
      'ymd-hm': '2025-04-14_09-30',
      dmy: '14-04-2025',
    },
    'ymd',
    { when: (v) => v.date !== 'none' },
  ),
  separator: field.text(s.separator, '-', {
    maxLength: 10,
    when: (v) => v.numbering === 'before' || v.numbering === 'after' || v.date !== 'none',
  }),
  extension: field.select(
    s.extension,
    { keep: s.extensionKeep, lower: s.extensionLower, upper: s.extensionUpper },
    'keep',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
