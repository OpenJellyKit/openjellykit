import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  size: field.segmented(
    s.size,
    { scale: s.byScale, width: s.byWidth, height: s.byHeight },
    'scale',
  ),
  scale: field.number(s.scale, 2, {
    min: 0.1,
    max: 32,
    step: 0.5,
    unit: '×',
    help: s.scaleHelp,
    when: (v) => v.size === 'scale',
  }),
  width: field.number(s.width, 1024, {
    min: 1,
    max: 16384,
    step: 1,
    unit: s.px,
    help: s.keepsProportions,
    when: (v) => v.size === 'width',
  }),
  height: field.number(s.height, 1024, {
    min: 1,
    max: 16384,
    step: 1,
    unit: s.px,
    help: s.keepsProportions,
    when: (v) => v.size === 'height',
  }),
  format: field.select(s.format, { png: s.png, jpeg: s.jpeg, webp: s.webp }, 'png'),
  quality: field.slider(
    s.quality,
    92,
    { min: 1, max: 100, step: 1, unit: '%' },
    { when: (v) => v.format !== 'png' },
  ),
  background: field.segmented(
    s.background,
    { transparent: s.transparent, white: s.white, color: s.custom },
    'transparent',
    { help: s.backgroundHelp },
  ),
  color: field.color(s.color, '#ffffff', { when: (v) => v.background === 'color' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
