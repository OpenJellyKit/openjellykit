import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  fill: field.segmented(
    s.fill,
    { color: s.fillColor, gradient: s.fillGradient, photo: s.fillPhoto },
    'color',
    { help: s.fillHelp },
  ),
  color: field.color(s.color, '#ffffff', {
    when: (v) => v.fill === 'color' || (v.fill === 'photo' && v.photoFit === 'contain'),
    help: s.colorHelp,
  }),
  from: field.color(s.from, '#fde68a', { when: (v) => v.fill === 'gradient' }),
  to: field.color(s.to, '#60a5fa', { when: (v) => v.fill === 'gradient' }),
  direction: field.select(
    s.direction,
    {
      down: s.directionDown,
      right: s.directionRight,
      'down-right': s.directionDownRight,
      'up-right': s.directionUpRight,
      radial: s.directionRadial,
    },
    'down',
    { when: (v) => v.fill === 'gradient' },
  ),
  photoFit: field.segmented(s.photoFit, { cover: s.cover, contain: s.contain }, 'cover', {
    when: (v) => v.fill === 'photo',
    help: s.photoFitHelp,
  }),
  padding: field.slider(
    s.padding,
    0,
    { min: 0, max: 50, step: 0.5, unit: s.percent },
    { help: s.paddingHelp },
  ),
  feather: field.segmented(
    s.feather,
    {
      none: s.featherNone,
      light: s.featherLight,
      medium: s.featherMedium,
      strong: s.featherStrong,
    },
    'none',
    { help: s.featherHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
