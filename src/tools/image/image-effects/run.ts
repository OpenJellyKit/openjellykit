import { applyEffect as applyFilter } from '@/engines/image-filters';
import { applyEffect as applyPixelEffect } from '@/engines/pixel-effects';
import type { Effect, Pixels } from './logic';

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
