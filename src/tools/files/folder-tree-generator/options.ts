import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  ignore: field.text(s.ignore, 'node_modules, .git, .DS_Store, Thumbs.db', {
    placeholder: s.ignorePlaceholder,
    mono: true,
    maxLength: 2000,
    help: s.ignoreHelp,
  }),
  style: field.segmented(s.style, { unicode: s.unicode, ascii: s.ascii }, 'unicode'),
  depth: field.number(s.depth, 0, { min: 0, max: 64, step: 1, help: s.depthHelp }),
  dirsFirst: field.toggle(s.dirsFirst, true),
  showSizes: field.toggle(s.showSizes, false),
  foldersOnly: field.toggle(s.foldersOnly, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
