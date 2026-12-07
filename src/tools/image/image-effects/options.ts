import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  effect: field.select(
    s.effect,
    {
      look: s.look,
      blur: s.blur,
      sharpen: s.sharpen,
      colorize: s.colorize,
      duotone: s.duotone,
      sepia: s.sepia,
      grayscale: s.grayscale,
      threshold: s.thresholdEffect,
      hue: s.hue,
      invert: s.invertEffect,
      gamma: s.gamma,
      posterize: s.posterize,
      solarize: s.solarize,
      edges: s.edges,
      emboss: s.emboss,
      sketch: s.sketch,
      pixelate: s.pixelate,
      grain: s.grain,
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
    // Sepia is a look with one strength too, and starts at the same 100%.
    { help: s.intensityHelp, when: (v) => v.effect === 'look' || v.effect === 'sepia' },
  ),

  radius: field.slider(
    s.radius,
    4,
    { min: 0, max: 100, step: 0.5, unit: s.px },
    { help: s.radiusHelp, when: (v) => v.effect === 'blur' },
  ),

  sharpenAmount: field.slider(
    s.amount,
    100,
    { min: 0, max: 500, step: 5, unit: s.percent },
    { when: (v) => v.effect === 'sharpen' },
  ),
  sharpenRadius: field.slider(
    s.radius,
    2,
    { min: 1, max: 20, step: 0.5, unit: s.px },
    { when: (v) => v.effect === 'sharpen' },
  ),
  sharpenThreshold: field.slider(
    s.threshold,
    0,
    { min: 0, max: 64, step: 1 },
    { help: s.sharpenThresholdHelp, when: (v) => v.effect === 'sharpen' },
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

  cutoffMode: field.segmented(
    s.cutoffMode,
    { manual: s.cutoffFixed, auto: s.cutoffAuto },
    'manual',
    { when: (v) => v.effect === 'threshold' },
  ),
  cutoff: field.slider(
    s.cutoff,
    128,
    { min: 0, max: 255, step: 1 },
    { help: s.cutoffHelp, when: (v) => v.effect === 'threshold' && v.cutoffMode === 'manual' },
  ),
  dither: field.select(
    s.dither,
    { none: s.ditherNone, diffusion: s.ditherDiffusion, ordered: s.ditherOrdered },
    'none',
    { when: (v) => v.effect === 'threshold' },
  ),

  hue: field.slider(
    s.hueAngle,
    90,
    { min: -180, max: 180, step: 1, unit: s.degrees },
    { help: s.hueAngleHelp, when: (v) => v.effect === 'hue' },
  ),

  invertAlpha: field.toggle(s.invertAlpha, false, {
    help: s.invertAlphaHelp,
    when: (v) => v.effect === 'invert',
  }),

  levels: field.slider(
    s.levels,
    4,
    { min: 2, max: 16, step: 1 },
    { help: s.levelsHelp, when: (v) => v.effect === 'posterize' },
  ),

  solarizeThreshold: field.slider(
    s.threshold,
    128,
    { min: 0, max: 255, step: 1 },
    { help: s.solarizeThresholdHelp, when: (v) => v.effect === 'solarize' },
  ),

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

  pencilWidth: field.slider(
    s.pencilWidth,
    10,
    { min: 1, max: 40, step: 1, unit: s.px },
    { help: s.pencilWidthHelp, when: (v) => v.effect === 'sketch' },
  ),

  block: field.slider(
    s.block,
    8,
    { min: 2, max: 64, step: 1, unit: s.px },
    { when: (v) => v.effect === 'pixelate' },
  ),
  palette: field.select(
    s.palette,
    {
      '0': s.allColors,
      '4': s.colorCount(4),
      '8': s.colorCount(8),
      '16': s.colorCount(16),
      '32': s.colorCount(32),
      '64': s.colorCount(64),
    },
    '16',
    { when: (v) => v.effect === 'pixelate' },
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
