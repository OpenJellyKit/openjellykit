import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { SAMPLE_CODE } from './sample';
import { s } from './strings';

export const fields = {
  code: field.text(s.code, SAMPLE_CODE, {
    multiline: true,
    mono: true,
    maxLength: 40_000,
    help: s.codeHelp,
  }),
  language: field.select(
    s.language,
    {
      typescript: s.typescript,
      javascript: s.javascript,
      python: s.python,
      xml: s.html,
      css: s.css,
      json: s.json,
      sql: s.sql,
      bash: s.bash,
      go: s.go,
      rust: s.rust,
      java: s.java,
      kotlin: s.kotlin,
      csharp: s.csharp,
      cpp: s.cpp,
      c: s.c,
      php: s.php,
      ruby: s.ruby,
      swift: s.swift,
      yaml: s.yaml,
      markdown: s.markdown,
      plain: s.plain,
    },
    'typescript',
  ),
  theme: field.select(
    s.theme,
    { night: s.themeNight, paper: s.themePaper, forest: s.themeForest, harbor: s.themeHarbor },
    'night',
  ),
  background: field.select(
    s.background,
    {
      dusk: s.bgDusk,
      ocean: s.bgOcean,
      meadow: s.bgMeadow,
      ember: s.bgEmber,
      graphite: s.bgGraphite,
      solid: s.bgSolid,
      none: s.bgNone,
    },
    'dusk',
  ),
  backgroundColor: field.color(s.backgroundColor, '#1f2937', {
    when: (v) => v.background === 'solid',
  }),
  padding: field.slider(s.padding, 56, { min: 0, max: 128, step: 4, unit: code`px` }),
  fontSize: field.slider(s.fontSize, 15, { min: 10, max: 28, step: 1, unit: code`px` }),
  window: field.toggle(s.window, true),
  title: field.text(s.title, code`retry.ts`, {
    maxLength: 60,
    placeholder: s.titlePlaceholder,
    when: (v) => v.window === true,
  }),
  lineNumbers: field.toggle(s.lineNumbers, false),
  tabWidth: field.segmented(s.tabWidth, { '2': '2', '4': '4', '8': '8' }, '2'),
  scale: field.segmented(s.scale, { '1': code`1×`, '2': code`2×`, '3': code`3×` }, '2', {
    help: s.scaleHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
