import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const SIZES = [256, 400, 512, 800, 1080] as const;

const sizeOptions = Object.fromEntries(
  SIZES.map((pixels) => [String(pixels), s.sizeOption(pixels)]),
) as Record<`${(typeof SIZES)[number]}`, string>;

export const fields = {
  shape: field.segmented(
    s.shape,
    { circle: s.circle, rounded: s.rounded, square: s.square },
    'circle',
  ),
  size: field.select(s.size, sizeOptions, '800'),
  zoom: field.slider(s.zoom, 100, { min: 50, max: 400, step: 1, unit: '%' }),
  focusX: field.slider(s.horizontal, 50, { min: 0, max: 100, step: 1, unit: '%' }),
  focusY: field.slider(s.vertical, 50, { min: 0, max: 100, step: 1, unit: '%' }),
  ringWidth: field.slider(
    s.ringWidth,
    3,
    { min: 0, max: 15, step: 0.5, unit: '%' },
    { help: s.ringHelp },
  ),
  ringColor: field.color(s.ringColor, '#2563eb', { when: (values) => values.ringWidth !== 0 }),
  background: field.color(s.background, '#e8edf3', { help: s.backgroundHelp }),
  transparentCorners: field.toggle(s.transparentCorners, true, {
    help: s.cornersHelp,
    when: (values) => values.shape !== 'square',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
