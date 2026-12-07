import { checkOutputSize } from '@/engines/image-canvas';
import { applyEffect as applyFilter, type Effect as FilterEffect } from '@/engines/image-filters';
import {
  applyEffect as applyPixelEffect,
  type Effect as PixelEffect,
  type Pixels,
} from '@/engines/pixel-effects';
import type { Options } from './options';

/** Every effect on the page: the tone, blur and gradient filters, and the whole-image pixel effects. */
export type Effect = FilterEffect | PixelEffect;
export type { Pixels };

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

/**
 * Runs one effect and returns the result. The filters work in place and hand back the buffer they
 * were given; the pixel effects return a new one. Either way the input must not be used again.
 */
export function runEffect(pixels: Pixels, effect: Effect): Pixels {
  switch (effect.kind) {
    case 'sepia':
    case 'invert':
    case 'hue':
    case 'posterize':
    case 'solarize':
    case 'sharpen':
    case 'threshold':
    case 'pixelate':
    case 'sketch':
      return applyPixelEffect(pixels, effect);
    default:
      applyFilter(pixels, effect);
      return pixels;
  }
}

/** The engine's description of the effect the fields describe. */
export function effectFor(v: Options): Effect {
  switch (v.effect) {
    case 'look':
      return { kind: 'look', look: v.look, intensity: v.intensity };
    case 'blur':
      return { kind: 'blur', radius: v.radius };
    case 'sharpen':
      return {
        kind: 'sharpen',
        amount: v.sharpenAmount,
        radius: v.sharpenRadius,
        threshold: v.sharpenThreshold,
      };
    case 'colorize':
      return { kind: 'colorize', color: v.tint, strength: v.strength };
    case 'duotone':
      return { kind: 'duotone', shadow: v.shadow, highlight: v.highlight };
    case 'sepia':
      return { kind: 'sepia', amount: v.intensity };
    case 'threshold':
      return {
        kind: 'threshold',
        cutoff: v.cutoff,
        auto: v.cutoffMode === 'auto',
        dither: v.dither,
      };
    case 'hue':
      return { kind: 'hue', degrees: v.hue };
    case 'invert':
      return { kind: 'invert', alpha: v.invertAlpha };
    case 'posterize':
      return { kind: 'posterize', levels: v.levels };
    case 'solarize':
      return { kind: 'solarize', threshold: v.solarizeThreshold };
    case 'edges':
      return { kind: 'edges', threshold: v.threshold, invert: v.invert };
    case 'emboss':
      return { kind: 'emboss', angle: v.angle, strength: v.depth };
    case 'sketch':
      return { kind: 'sketch', radius: v.pencilWidth };
    case 'pixelate':
      return { kind: 'pixelate', block: v.block, colors: Number(v.palette) };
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
  sharpen: 'sharpened',
  colorize: 'tinted',
  duotone: 'duotone',
  sepia: 'sepia',
  grayscale: 'black-and-white',
  threshold: 'black-white',
  hue: 'hue-shifted',
  invert: 'inverted',
  gamma: 'gamma',
  posterize: 'posterized',
  solarize: 'solarized',
  edges: 'edges',
  emboss: 'embossed',
  sketch: 'sketch',
  pixelate: 'pixel-art',
  grain: 'grain',
  vignette: 'vignette',
};

export function fileName(v: Options): string {
  return v.effect === 'look' ? `image-${v.look}` : `image-${FILE_PART[v.effect]}`;
}
