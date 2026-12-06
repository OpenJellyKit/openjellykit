import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  type: field.segmented(
    s.typeLabel,
    { linear: s.linear, radial: s.radial, conic: s.conic },
    'linear',
  ),
  angle: field.slider(
    s.angle,
    135,
    { min: 0, max: 360, step: 1, unit: s.deg },
    { when: (values) => values.type !== 'radial' },
  ),
  shape: field.segmented(s.shape, { circle: s.circle, ellipse: s.ellipse }, 'ellipse', {
    when: (values) => values.type === 'radial',
  }),
  start: field.color(s.startColor, '#0b7c78'),
  useMiddle: field.toggle(s.addAMiddleColor),
  middle: field.color(s.middleColor, '#f59e0b', { when: (values) => values.useMiddle === true }),
  middleAt: field.slider(
    s.middlePosition,
    50,
    { min: 0, max: 100, step: 1, unit: '%' },
    { when: (values) => values.useMiddle === true },
  ),
  end: field.color(s.endColor, '#7c3aed'),
  space: field.select(
    s.blendColorsIn,
    { oklch: s.oklchSmoothVivid, srgb: s.srgbClassic, hsl: s.hslAroundTheHueWheel },
    'oklch',
  ),
} satisfies Fields;
