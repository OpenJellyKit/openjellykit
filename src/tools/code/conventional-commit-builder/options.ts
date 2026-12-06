import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  type: field.select(
    s.type,
    {
      feat: s.typeFeat,
      fix: s.typeFix,
      docs: s.typeDocs,
      style: s.typeStyle,
      refactor: s.typeRefactor,
      perf: s.typePerf,
      test: s.typeTest,
      build: s.typeBuild,
      ci: s.typeCi,
      chore: s.typeChore,
      revert: s.typeRevert,
    },
    'feat',
  ),
  scope: field.text(s.scope, '', {
    mono: true,
    maxLength: 60,
    placeholder: s.scopePlaceholder,
    help: s.scopeHelp,
  }),
  description: field.text(s.description, s.descriptionPlaceholder, {
    maxLength: 200,
    placeholder: s.descriptionPlaceholder,
  }),
  body: field.text(s.body, '', { multiline: true, maxLength: 8000, help: s.bodyHelp }),
  wrapBody: field.toggle(s.wrapBody, true),
  breaking: field.toggle(s.breaking, false, { help: s.breakingHelp }),
  breakingNote: field.text(s.breakingNote, '', {
    multiline: true,
    maxLength: 2000,
    help: s.breakingNoteHelp,
    when: (v) => v.breaking === true,
  }),
  footers: field.text(s.footers, '', {
    multiline: true,
    mono: true,
    maxLength: 4000,
    placeholder: s.footersPlaceholder,
    help: s.footersHelp,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
