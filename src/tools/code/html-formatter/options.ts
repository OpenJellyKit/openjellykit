import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { format: s.format, minify: s.minify }, 'format'),
  indent: field.segmented(s.indent, { '2': s.twoSpaces, '4': s.fourSpaces, tab: s.tabs }, '2', {
    when: (v) => v.mode === 'format',
  }),
  width: field.segmented(
    s.lineWidth,
    { '80': s.chars80, '100': s.chars100, '120': s.chars120 },
    '80',
    {
      when: (v) => v.mode === 'format',
    },
  ),
  attributes: field.segmented(
    s.attributes,
    { wrap: s.attributesWrap, each: s.attributesEach },
    'wrap',
    { when: (v) => v.mode === 'format' },
  ),
  removeComments: field.toggle(s.removeComments, true, {
    help: s.removeCommentsHelp,
    when: (v) => v.mode === 'minify',
  }),
  minifyCss: field.toggle(s.minifyCss, true, { when: (v) => v.mode === 'minify' }),
  minifyJs: field.toggle(s.minifyJs, false, {
    help: s.minifyJsHelp,
    when: (v) => v.mode === 'minify',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
