import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  aspect: field.select(
    s.aspect,
    {
      free: s.free,
      '1:1': s.ratio(1, 1),
      '4:3': s.ratio(4, 3),
      '3:2': s.ratio(3, 2),
      '16:9': s.ratio(16, 9),
      '4:5': s.ratio(4, 5),
      '9:16': s.ratio(9, 16),
    },
    'free',
  ),
  // Turns a locked shape on its side: 4:3 becomes 3:4. Nothing to turn while free or square.
  swapped: field.toggle(s.swapped, false, {
    when: (v) => v.aspect !== 'free' && v.aspect !== '1:1',
  }),
  format: field.select(
    s.saveAs,
    { same: s.sameAsOriginal, png: 'PNG', jpeg: 'JPEG', webp: s.webp },
    'same',
  ),
  quality: field.slider(
    s.quality,
    92,
    { min: 1, max: 100, step: 1 },
    { when: (v) => v.format !== 'png' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
