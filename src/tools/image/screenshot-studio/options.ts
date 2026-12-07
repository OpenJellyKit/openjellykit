import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  // Background
  background: field.segmented(
    s.background,
    { preset: s.bgPreset, solid: s.bgSolid, custom: s.bgCustom, none: s.bgNone },
    'preset',
  ),
  preset: field.select(
    s.preset,
    {
      lagoon: s.presetLagoon,
      dawn: s.presetDawn,
      orchid: s.presetOrchid,
      ember: s.presetEmber,
      meadow: s.presetMeadow,
      glacier: s.presetGlacier,
      sorbet: s.presetSorbet,
      dusk: s.presetDusk,
      paper: s.presetPaper,
      fog: s.presetFog,
      slate: s.presetSlate,
      night: s.presetNight,
    },
    'lagoon',
    { when: (v) => v.background === 'preset' },
  ),
  solid: field.color(s.solid, '#e9edf3', { when: (v) => v.background === 'solid' }),
  from: field.color(s.from, '#6d5df6', { when: (v) => v.background === 'custom' }),
  to: field.color(s.to, '#22c1c3', { when: (v) => v.background === 'custom' }),
  angle: field.slider(
    s.angle,
    135,
    { min: 0, max: 360, step: 5, unit: s.degrees },
    { when: (v) => v.background === 'custom' },
  ),

  // Frame
  aspect: field.select(
    s.aspect,
    {
      auto: s.aspectAuto,
      '16:9': s.ratio(16, 9),
      '4:3': s.ratio(4, 3),
      '1:1': s.ratio(1, 1),
      '4:5': s.ratio(4, 5),
      '9:16': s.ratio(9, 16),
    },
    'auto',
  ),
  padding: field.slider(s.padding, 10, { min: 0, max: 30, step: 1 }),
  radius: field.slider(s.radius, 24, { min: 0, max: 100, step: 1 }),
  shadow: field.slider(s.shadow, 60, { min: 0, max: 100, step: 1 }),
  inset: field.toggle(s.inset, false),
  bar: field.segmented(s.bar, { none: s.barNone, light: s.barLight, dark: s.barDark }, 'none'),

  // Annotations
  color: field.color(s.markColor, '#e5383b'),
  redact: field.segmented(
    s.redactStyle,
    { pixelate: s.redactPixelate, blur: s.redactBlur, solid: s.redactSolid },
    'pixelate',
  ),

  // Output
  scale: field.segmented(s.scale, { '1': s.scaleOne, '2': s.scaleTwo }, '1'),
  format: field.select(s.saveAs, { png: 'PNG', webp: s.webp, jpeg: 'JPEG' }, 'png'),
  quality: field.slider(
    s.quality,
    92,
    { min: 1, max: 100, step: 1 },
    { when: (v) => v.format !== 'png' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
