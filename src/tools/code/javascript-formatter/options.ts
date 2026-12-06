import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  language: field.segmented(
    s.language,
    { javascript: s.javascript, typescript: s.typescript },
    'javascript',
    { help: s.languageHelp },
  ),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, tab: s.tabs }, '2'),
  printWidth: field.select(s.printWidth, { '80': '80', '100': '100', '120': '120' }, '80', {
    help: s.printWidthHelp,
  }),
  quotes: field.segmented(s.quotes, { double: s.double, single: s.single }, 'double'),
  trailingComma: field.segmented(
    s.trailingComma,
    { all: s.commaAll, es5: s.commaEs5, none: s.commaNone },
    'all',
    { help: s.trailingCommaHelp },
  ),
  semicolons: field.toggle(s.semicolons, true),
  arrowParens: field.toggle(s.arrowParens, true, { help: s.arrowParensHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
