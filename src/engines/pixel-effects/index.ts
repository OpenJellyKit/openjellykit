/**
 * Pixel effects: whole-image filters on straight RGBA (invert, hue, sepia, posterize, solarize,
 * threshold with dithering, unsharp mask, pencil sketch, pixelate with palette reduction) and a
 * halftone dot screen. The pixel functions are pure and run anywhere; the file functions decode
 * with `@/engines/image-canvas`, do the work in a worker and encode. See README.md.
 */

export {
  applyEffect,
  bayerMatrix,
  hueShift,
  invert,
  lumaPlane,
  otsuThreshold,
  pixelate,
  posterize,
  rotateHue,
  sepia,
  sharpen,
  sketch,
  solarize,
  threshold,
  type Dither,
  type Effect,
  type ThresholdResult,
} from './effects';
export { blurPlane, boxWidths } from './blur';
export {
  checkColor,
  dotRadius,
  halftone,
  halftoneSvg,
  MAX_DOTS,
  MAX_SVG_DOTS,
  type Halftone,
  type HalftoneOptions,
} from './halftone';
export { effectOutputName, effectOutputType, extensionFor } from './output';
export { flatten, luma, type Pixels, type Progress } from './pixels';
export {
  createColorIndexLookup,
  medianCut,
  medianCutRgba,
  nearestColor,
  type ColorIndexLookup,
  type Rgb,
} from './quantize';
export { EFFECT_MAX_PIXELS, EFFECT_QUALITY } from './limits';
export { encodePixels, imageFacts, readPixels, type ReadImage } from './io';
export {
  applyEffectToFile,
  halftoneFile,
  type EffectFile,
  type EffectJob,
  type HalftoneFileOptions,
} from './browser';
