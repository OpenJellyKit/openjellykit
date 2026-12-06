import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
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
    { when: (v) => v.format !== 'png' },
  ),
  maxSide: field.number(s.longestSideAtMost, 0, {
    min: 0,
    max: 16384,
    step: 1,
    unit: s.px,
    help: s.n0KeepsTheOriginalDimensions,
  }),
  background: field.color(s.backgroundForTransparency, '#ffffff', {
    when: (v) => v.format === 'jpeg',
  }),
} satisfies Fields;
