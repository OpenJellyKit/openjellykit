import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  delimiter: field.select(
    s.delimiter,
    { auto: s.auto, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
  separator: field.select(
    s.separator,
    { blank: s.blankLine, dashed: s.dashedLine, page: s.pageBreak },
    'dashed',
    { help: s.separatorHelp },
  ),
  fileName: field.text(s.fileName, 'letter-{{#}}', {
    mono: true,
    maxLength: 200,
    help: s.fileNameHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
