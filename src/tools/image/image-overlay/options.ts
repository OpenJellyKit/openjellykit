import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const BLEND_LABELS = {
  normal: s.normal,
  multiply: s.multiply,
  screen: s.screen,
  overlay: s.overlay,
  darken: s.darken,
  lighten: s.lighten,
  'color-dodge': s.colorDodge,
  'color-burn': s.colorBurn,
  'hard-light': s.hardLight,
  'soft-light': s.softLight,
  difference: s.difference,
  exclusion: s.exclusion,
  hue: s.hue,
  saturation: s.saturation,
  color: s.color,
  luminosity: s.luminosity,
} as const;

export const fields = {
  position: field.select(
    s.position,
    {
      'top-left': s.topLeft,
      top: s.top,
      'top-right': s.topRight,
      left: s.left,
      center: s.center,
      right: s.right,
      'bottom-left': s.bottomLeft,
      bottom: s.bottom,
      'bottom-right': s.bottomRight,
    },
    'center',
  ),
  offsetX: field.slider(
    s.offsetX,
    0,
    { min: -100, max: 100, step: 0.5, unit: s.percent },
    { help: s.offsetXHelp },
  ),
  offsetY: field.slider(
    s.offsetY,
    0,
    { min: -100, max: 100, step: 0.5, unit: s.percent },
    { help: s.offsetYHelp },
  ),
  scale: field.slider(
    s.scale,
    50,
    { min: 1, max: 300, step: 1, unit: s.percent },
    { help: s.scaleHelp },
  ),
  rotation: field.slider(s.rotation, 0, { min: -180, max: 180, step: 1, unit: s.degrees }),
  opacity: field.slider(s.opacity, 100, { min: 0, max: 100, step: 1, unit: s.percent }),
  blend: field.select(s.blend, BLEND_LABELS, 'normal'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
