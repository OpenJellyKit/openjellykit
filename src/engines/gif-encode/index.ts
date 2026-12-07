/**
 * GIF encode engine: turns RGBA frames into an animated GIF with a palette per frame or one
 * shared palette, three dithering modes, per-frame delays and a play count. Pure data in and out
 * (no DOM), so it runs in a worker. The LZW encoder and the colour quantiser are gifenc's. See
 * README.md.
 */

export {
  MAX_DELAY_MS,
  MAX_GIF_FRAMES,
  MAX_GIF_SIDE,
  MAX_PLAYS,
  MIN_DELAY_MS,
  type Dither,
  type GifFrame,
  type GifHooks,
  type GifOptions,
  type Palette,
  type PaletteMode,
} from './constants';
export {
  checkGif,
  checkIndexedAnimation,
  checkIndexedImage,
  ditherToPalette,
  encodeGif,
  encodeIndexedAnimation,
  encodeIndexedGif,
  nearestFinder,
  repeatField,
  sharedSample,
  type IndexedAnimationOptions,
  type IndexedFrame,
  type IndexedImage,
} from './encode';
