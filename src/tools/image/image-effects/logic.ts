import { checkOutputSize } from '@/engines/image-canvas';
import type { Effect } from '@/engines/image-filters';
import type { Options } from './options';

/**
 * The largest picture the effects take. Blur and the edge effects hold a few extra planes the
 * size of the picture; past this an ordinary laptop tab runs short of memory.
 */
export const MAX_EFFECT_PIXELS = 40_000_000;

/** Up to this many pixels an effect runs on the main thread: quicker than a worker round trip. */
export const MAIN_THREAD_PIXELS = 1_000_000;

/** Refuses a picture too large to process here, or to draw in this browser. */
export function checkPictureSize(size: { width: number; height: number }, maxCanvas: number) {
  checkOutputSize(size, Math.min(MAX_EFFECT_PIXELS, maxCanvas));
}

/** The engine's description of the effect the fields describe. */
export function effectFor(v: Options): Effect {
  switch (v.effect) {
    case 'look':
      return { kind: 'look', look: v.look, intensity: v.intensity };
    case 'blur':
      return { kind: 'blur', radius: v.radius };
    case 'colorize':
      return { kind: 'colorize', color: v.tint, strength: v.strength };
    case 'duotone':
      return { kind: 'duotone', shadow: v.shadow, highlight: v.highlight };
    case 'edges':
      return { kind: 'edges', threshold: v.threshold, invert: v.invert };
    case 'emboss':
      return { kind: 'emboss', angle: v.angle, strength: v.depth };
    case 'grain':
      return {
        kind: 'grain',
        amount: v.amount,
        size: v.grainSize,
        color: v.grainColor === 'color',
      };
    case 'gamma':
      return { kind: 'gamma', gamma: v.gamma };
    case 'grayscale':
      return { kind: 'grayscale', mix: v.mix, red: v.red, green: v.green, blue: v.blue };
    case 'vignette':
      return {
        kind: 'vignette',
        amount: v.vignetteAmount,
        size: v.vignetteSize,
        softness: v.vignetteSoftness,
        light: v.vignetteTone === 'light',
      };
  }
}

const FILE_PART: Record<Options['effect'], string> = {
  look: 'look',
  blur: 'blurred',
  colorize: 'tinted',
  duotone: 'duotone',
  edges: 'edges',
  emboss: 'embossed',
  grain: 'grain',
  gamma: 'gamma',
  grayscale: 'black-and-white',
  vignette: 'vignette',
};

export function fileName(v: Options): string {
  return v.effect === 'look' ? `image-${v.look}` : `image-${FILE_PART[v.effect]}`;
}
