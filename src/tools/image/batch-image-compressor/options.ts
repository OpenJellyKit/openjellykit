import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  aim: field.segmented(s.aimFor, { quality: s.aQuality, size: s.aFileSize }, 'quality', {
    help: s.aimHelp,
  }),
  // A menu, not a row of buttons: "Same as original" does not fit four to a row on a phone.
  format: field.select(
    s.saveAs,
    { same: s.sameAsOriginal, webp: s.webpSmallest, jpeg: 'JPEG', png: 'PNG' },
    'same',
  ),
  quality: field.slider(
    s.quality,
    80,
    { min: 1, max: 100, step: 1 },
    { when: (v) => v.aim === 'quality' && v.format !== 'png' },
  ),
  targetKb: field.number(s.targetSize, 200, {
    min: 1,
    max: 102_400,
    step: 1,
    unit: s.kb,
    help: s.targetHelp,
    when: (v) => v.aim === 'size',
  }),
  maxSide: field.number(s.longestSide, 0, {
    min: 0,
    max: 16_384,
    step: 1,
    unit: s.px,
    help: s.longestSideHelp,
  }),
  background: field.color(s.background, '#ffffff', { when: (v) => v.format === 'jpeg' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
