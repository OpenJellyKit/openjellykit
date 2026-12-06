import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  jsx: field.select(
    s.jsx,
    {
      none: s.jsxNone,
      preserve: s.jsxPreserve,
      automatic: s.jsxAutomatic,
      classic: s.jsxClassic,
    },
    'none',
    { help: s.jsxHelp },
  ),
  importSource: field.text(s.importSource, 'react', {
    mono: true,
    maxLength: 214,
    when: (values) => values.jsx === 'automatic',
  }),
  pragma: field.text(s.pragma, code`React.createElement`, {
    mono: true,
    maxLength: 100,
    when: (values) => values.jsx === 'classic',
  }),
  fragmentPragma: field.text(s.fragmentPragma, code`React.Fragment`, {
    mono: true,
    maxLength: 100,
    when: (values) => values.jsx === 'classic',
  }),
  modules: field.segmented(s.modules, { esm: s.esm, commonjs: s.commonjs }, 'esm'),
  keepUnusedImports: field.toggle(s.keepUnusedImports, false, { help: s.keepUnusedImportsHelp }),
  layout: field.segmented(s.layout, { keep: s.layoutKeep, reformat: s.layoutReformat }, 'keep', {
    help: s.layoutHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
