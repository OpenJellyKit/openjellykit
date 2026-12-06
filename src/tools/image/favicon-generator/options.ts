import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  mode: field.segmented(s.mode, { image: s.modeImage, text: s.modeText }, 'image'),
  text: field.text(s.text, 'A', {
    maxLength: 32,
    help: s.textHelp,
    when: (v) => v.mode === 'text',
  }),
  font: field.select(s.font, { sans: s.fontSans, serif: s.fontSerif, mono: s.fontMono }, 'sans', {
    when: (v) => v.mode === 'text',
  }),
  bold: field.toggle(s.bold, true, { when: (v) => v.mode === 'text' }),
  textColor: field.color(s.textColor, '#ffffff', { when: (v) => v.mode === 'text' }),
  shape: field.select(
    s.shape,
    { none: s.shapeNone, square: s.shapeSquare, rounded: s.shapeRounded, circle: s.shapeCircle },
    'none',
  ),
  tileColor: field.color(s.tileColor, '#0b7c78', { when: (v) => v.shape !== 'none' }),
  padding: field.slider(s.padding, 8, { min: 0, max: 40, step: 1, unit: '%' }),
  appName: field.text(s.appName, s.defaultAppName, { maxLength: 60, help: s.appNameHelp }),
  themeColor: field.color(s.themeColor, '#ffffff', { help: s.themeColorHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
