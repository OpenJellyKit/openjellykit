/**
 * Image filters engine: whole-image pixel effects on RGBA data (the shape of `ImageData`).
 * Framework-free and DOM-free, so it runs the same in a test, on the main thread and in a worker.
 * See README.md.
 */

import { ToolError } from '@/lib/errors';
import { applyBlur } from './blur';
import { applyEdges, applyEmboss } from './gradient';
import { applyGrain } from './grain';
import { checkPixels, parseHexColor, type Pixels } from './pixels';
import { s } from './strings';
import {
  applyColorize,
  applyDuotone,
  applyGamma,
  applyGrayscale,
  applyLook,
  GRADES,
  grayWeights,
  type GrayMix,
  type LookName,
} from './tone';
import { applyVignette } from './vignette';

export { boxWidths, MAX_BLUR_RADIUS } from './blur';
export { sobel } from './gradient';
export { GRAIN_SIGMA_AT_FULL, MAX_GRAIN_SIZE } from './grain';
export { LUMA_601, LUMA_709, luma, parseHexColor, type Pixels, type Rgb } from './pixels';
export {
  GRADES,
  GRAY_MIXES,
  gammaTable,
  grayWeights,
  LOOKS,
  type Grade,
  type GrayMix,
  type LookName,
} from './tone';
export { vignetteWeight } from './vignette';

/** One effect and its settings. Colours are `#rrggbb`; percentages are 0 to 100. */
export type Effect =
  | { kind: 'look'; look: LookName; intensity: number }
  | { kind: 'blur'; radius: number }
  | { kind: 'colorize'; color: string; strength: number }
  | { kind: 'duotone'; shadow: string; highlight: string }
  | { kind: 'edges'; threshold: number; invert: boolean }
  | { kind: 'emboss'; angle: number; strength: number }
  | { kind: 'grain'; amount: number; size: number; color: boolean; seed?: number }
  | { kind: 'gamma'; gamma: number }
  | { kind: 'grayscale'; mix: GrayMix; red?: number; green?: number; blue?: number }
  | { kind: 'vignette'; amount: number; size: number; softness: number; light: boolean };

export type EffectKind = Effect['kind'];

export const EFFECT_KINDS: readonly EffectKind[] = [
  'look',
  'blur',
  'colorize',
  'duotone',
  'edges',
  'emboss',
  'grain',
  'gamma',
  'grayscale',
  'vignette',
];

/**
 * Applies `effect` to `pixels` and returns them. Works in place: the input's data is changed and
 * is the data returned, so a worker can take the buffer, change it and hand it back without a copy.
 * Settings out of range are clamped; a colour that is not `#rrggbb` is a ToolError.
 */
export function applyEffect(pixels: Pixels, effect: Effect): Pixels {
  checkPixels(pixels);
  switch (effect.kind) {
    case 'look':
      if (!Object.hasOwn(GRADES, effect.look)) throw new ToolError(s.unknownEffect(effect.look));
      return applyLook(pixels, effect.look, effect.intensity);
    case 'blur':
      return applyBlur(pixels, effect.radius);
    case 'colorize':
      return applyColorize(pixels, parseHexColor(effect.color), effect.strength);
    case 'duotone':
      return applyDuotone(pixels, parseHexColor(effect.shadow), parseHexColor(effect.highlight));
    case 'edges':
      return applyEdges(pixels, effect.threshold, effect.invert);
    case 'emboss':
      return applyEmboss(pixels, effect.angle, effect.strength);
    case 'grain':
      return applyGrain(pixels, effect.amount, effect.size, effect.color, effect.seed);
    case 'gamma':
      return applyGamma(pixels, effect.gamma);
    case 'grayscale':
      return applyGrayscale(
        pixels,
        grayWeights(effect.mix, [effect.red ?? 0, effect.green ?? 0, effect.blue ?? 0]),
      );
    case 'vignette':
      return applyVignette(pixels, effect.amount, effect.size, effect.softness, effect.light);
    default:
      throw new ToolError(s.unknownEffect(String((effect as { kind: unknown }).kind)));
  }
}
