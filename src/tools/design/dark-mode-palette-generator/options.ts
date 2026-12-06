import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  palette: field.text(s.palette, s.sample, {
    multiline: true,
    mono: true,
    maxLength: 8000,
    placeholder: s.palettePlaceholder,
    help: s.paletteHelp,
  }),
  backgroundToken: field.text(s.backgroundToken, 'background', {
    mono: true,
    maxLength: 80,
    help: s.backgroundTokenHelp,
  }),
  darkBackground: field.color(s.darkBackground, '#121417'),
  chroma: field.slider(
    s.chroma,
    90,
    { min: 40, max: 100, step: 5, unit: '%' },
    { help: s.chromaHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
