import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  output: field.segmented(s.output, { csv: s.outputCsv, xlsx: s.outputXlsx }, 'csv'),
  pages: field.text(s.pages, '', { placeholder: s.pagesPlaceholder, help: s.pagesHelp }),
  wrap: field.select(s.wrap, { space: s.wrapSpace, newline: s.wrapNewline }, 'space'),
  formulas: field.select(
    s.formulas,
    { protect: s.formulasProtect, keep: s.formulasKeep },
    'protect',
    { help: s.formulasHelp, when: (values) => values.output === 'csv' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
