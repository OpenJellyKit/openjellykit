import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  turn: field.segmented(
    s.turn,
    { '90': s.right, '180': s.upsideDown, '270': s.left, '0': s.noTurn },
    '90',
  ),
  flipH: field.toggle(s.flipH, false, { help: s.flipHelp }),
  flipV: field.toggle(s.flipV, false),
  format: field.select(
    s.saveAs,
    { same: s.sameAsOriginal, jpeg: 'JPEG', png: 'PNG', webp: s.webp },
    'same',
  ),
  quality: field.slider(
    s.quality,
    92,
    { min: 1, max: 100, step: 1 },
    { help: s.qualityHelp, when: (v) => v.format !== 'png' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
