import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  effect: field.select(
    s.effect,
    {
      look: s.look,
      blur: s.blur,
      colorize: s.colorize,
      duotone: s.duotone,
      edges: s.edges,
      emboss: s.emboss,
      grain: s.grain,
      gamma: s.gamma,
      grayscale: s.grayscale,
      vignette: s.vignette,
    },
    'look',
  ),

  look: field.select(
    s.lookName,
    { noir: s.noir, warm: s.warm, matte: s.matte, fade: s.fade, vivid: s.vivid },
    'vivid',
    { when: (v) => v.effect === 'look' },
  ),
  intensity: field.slider(
    s.intensity,
    100,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.intensityHelp, when: (v) => v.effect === 'look' },
  ),

  radius: field.slider(
    s.radius,
    4,
    { min: 0, max: 100, step: 0.5, unit: s.px },
    { help: s.radiusHelp, when: (v) => v.effect === 'blur' },
  ),

  tint: field.color(s.tint, '#c8742c', { when: (v) => v.effect === 'colorize' }),
  strength: field.slider(
    s.strength,
    60,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.strengthHelp, when: (v) => v.effect === 'colorize' },
  ),

  shadow: field.color(s.shadow, '#1d2b64', { when: (v) => v.effect === 'duotone' }),
  highlight: field.color(s.highlight, '#f8cdda', { when: (v) => v.effect === 'duotone' }),

  threshold: field.slider(
    s.threshold,
    0,
    { min: 0, max: 255, step: 1 },
    { help: s.thresholdHelp, when: (v) => v.effect === 'edges' },
  ),
  invert: field.toggle(s.invert, false, { when: (v) => v.effect === 'edges' }),

  angle: field.slider(
    s.angle,
    135,
    { min: 0, max: 359, step: 1, unit: s.degrees },
    { help: s.angleHelp, when: (v) => v.effect === 'emboss' },
  ),
  depth: field.slider(
    s.depth,
    1,
    { min: 0.1, max: 5, step: 0.1 },
    { when: (v) => v.effect === 'emboss' },
  ),

  amount: field.slider(
    s.amount,
    35,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { when: (v) => v.effect === 'grain' },
  ),
  grainSize: field.slider(
    s.grainSize,
    1,
    { min: 1, max: 8, step: 1, unit: s.px },
    { when: (v) => v.effect === 'grain' },
  ),
  grainColor: field.segmented(s.grainColor, { mono: s.mono, color: s.color }, 'mono', {
    when: (v) => v.effect === 'grain',
  }),

  gamma: field.slider(
    s.gammaValue,
    1.4,
    { min: 0.1, max: 5, step: 0.05 },
    { help: s.gammaHelp, when: (v) => v.effect === 'gamma' },
  ),

  mix: field.select(
    s.mix,
    { rec709: s.rec709, rec601: s.rec601, average: s.average, custom: s.custom },
    'rec709',
    { help: s.mixHelp, when: (v) => v.effect === 'grayscale' },
  ),
  red: field.slider(
    s.red,
    40,
    { min: -200, max: 200, step: 1, unit: s.percent },
    { when: (v) => v.effect === 'grayscale' && v.mix === 'custom' },
  ),
  green: field.slider(
    s.green,
    40,
    { min: -200, max: 200, step: 1, unit: s.percent },
    { when: (v) => v.effect === 'grayscale' && v.mix === 'custom' },
  ),
  blue: field.slider(
    s.blue,
    20,
    { min: -200, max: 200, step: 1, unit: s.percent },
    { when: (v) => v.effect === 'grayscale' && v.mix === 'custom' },
  ),

  vignetteAmount: field.slider(
    s.vignetteAmount,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.vignetteAmountHelp, when: (v) => v.effect === 'vignette' },
  ),
  vignetteSize: field.slider(
    s.vignetteSize,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.vignetteSizeHelp, when: (v) => v.effect === 'vignette' },
  ),
  vignetteSoftness: field.slider(
    s.vignetteSoftness,
    50,
    { min: 0, max: 100, step: 1, unit: s.percent },
    { help: s.vignetteSoftnessHelp, when: (v) => v.effect === 'vignette' },
  ),
  vignetteTone: field.segmented(
    s.vignetteTone,
    { dark: s.vignetteDark, light: s.vignetteLight },
    'dark',
    { when: (v) => v.effect === 'vignette' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
