import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/**
 * How a signature is made and what goes with it. Kept here, free of React, so
 * a preset route can be checked against them. The signature itself (the
 * strokes, the typed name, the picture) is not an option: it is the person's.
 */
export const fields = {
  mode: field.segmented(
    s.mode,
    { draw: s.modeDraw, type: s.modeType, upload: s.modeUpload },
    'draw',
  ),
  ink: field.segmented(s.ink, { black: s.inkBlack, navy: s.inkNavy, grey: s.inkGrey }, 'black', {
    when: (values) => values.mode !== 'upload',
  }),
  thickness: field.slider(
    s.thickness,
    3,
    { min: 1, max: 8, step: 1 },
    { when: (values) => values.mode === 'draw' },
  ),
  style: field.select(
    s.style,
    { script: s.styleScript, hand: s.styleHand, serif: s.styleSerif, clean: s.styleClean },
    'script',
    { when: (values) => values.mode === 'type' },
  ),
  removeBackground: field.toggle(s.removeBackground, true, {
    help: s.removeBackgroundHelp,
    when: (values) => values.mode === 'upload',
  }),
  addDate: field.toggle(s.addDate, false, { help: s.addDateHelp }),
  dateFormat: field.select(
    s.dateFormat,
    { long: s.dateLong, iso: s.dateIso, dayFirst: s.dateDayFirst, monthFirst: s.dateMonthFirst },
    'long',
    { when: (values) => values.addDate === true },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
