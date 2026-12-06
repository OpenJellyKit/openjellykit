/**
 * Image keying engine: make a background transparent, by chroma (green and blue screens) or by
 * plain colour (a flat backdrop, from the edges or everywhere). The keying functions are pure and
 * work in place on RGBA bytes, so they run in a worker or a unit test; `editPixels` is the
 * browser half that decodes, hands over the pixels and saves PNG. See README.md.
 */

export {
  CHROMA_SOFTNESS_SPAN,
  CHROMA_TOLERANCE_SPAN,
  chromaDistance,
  chromaKey,
  detectBackground,
  dominantChannel,
  parseHexColor,
  rampAlpha,
  removeBackground,
  rgbDistance,
  SOLID_SOFTNESS_SPAN,
  SOLID_TOLERANCE_SPAN,
  toHexColor,
  type BackgroundMode,
  type ChromaKeyOptions,
  type KeyStats,
  type RemoveBackgroundOptions,
  type Rgb,
} from './keying';
export { editPixels, MAX_KEYING_PIXELS, type EditPixelsOptions, type Pixels } from './pixels';
