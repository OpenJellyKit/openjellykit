import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.segmented(s.direction, { escape: s.escape, unescape: s.unescape }, 'escape'),
  language: field.select(
    s.language,
    {
      javascript: s.javascript,
      java: s.java,
      csharp: s.csharp,
      python: s.python,
      sql: s.sql,
      mysql: s.mysql,
      csv: s.csv,
      shell: s.shell,
      regex: s.regex,
    },
    'javascript',
  ),
  wrap: field.toggle(s.wrap, false, {
    help: s.wrapHelp,
    when: (values) => values.direction === 'escape' && values.language !== 'regex',
  }),
  asciiOnly: field.toggle(s.asciiOnly, false, {
    help: s.asciiOnlyHelp,
    when: (values) =>
      values.direction === 'escape' &&
      (values.language === 'javascript' ||
        values.language === 'java' ||
        values.language === 'csharp' ||
        values.language === 'python'),
  }),
  delimiter: field.segmented(
    s.delimiter,
    { comma: s.comma, semicolon: s.semicolon, tab: s.tab },
    'comma',
    { when: (values) => values.language === 'csv' && values.direction === 'escape' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Language = Options['language'];
