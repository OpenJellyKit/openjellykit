import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  turn: field.segmented(
    s.turn,
    { '0': s.noTurn, '90': s.right, '180': s.upsideDown, '270': s.left },
    '0',
  ),
  straighten: field.slider(
    s.straighten,
    0,
    { min: -45, max: 45, step: 0.1, unit: s.degrees },
    { help: s.straightenHelp },
  ),
  corners: field.segmented(s.corners, { crop: s.crop, fill: s.fill }, 'crop', {
    help: s.cornersHelp,
    when: (v) => v.straighten !== 0,
  }),
  background: field.color(s.background, '#ffffff', {
    when: (v) => v.straighten !== 0 && v.corners === 'fill',
  }),
  flipH: field.toggle(s.flipH, false),
  flipV: field.toggle(s.flipV, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
