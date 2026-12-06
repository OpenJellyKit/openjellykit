import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  compress: field.toggle(s.compress, true, { help: s.compressHelp }),
  mangle: field.toggle(s.mangle, true, { help: s.mangleHelp }),
  topLevel: field.toggle(s.topLevel, false, {
    help: s.topLevelHelp,
    when: (values) => values.compress === true || values.mangle === true,
  }),
  module: field.toggle(s.module, false, { help: s.moduleHelp }),
  dropConsole: field.toggle(s.dropConsole, false, {
    help: s.dropConsoleHelp,
    when: (values) => values.compress === true,
  }),
  comments: field.segmented(
    s.comments,
    { none: s.commentsNone, licence: s.commentsLicence, all: s.commentsAll },
    'licence',
    { help: s.commentsHelp },
  ),
  sourceMap: field.segmented(
    s.sourceMap,
    { none: s.mapNone, inline: s.mapInline, file: s.mapFile },
    'none',
    { help: s.sourceMapHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
