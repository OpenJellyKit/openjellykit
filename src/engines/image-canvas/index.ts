/**
 * Image canvas engine: recognise, decode, redraw and encode raster images with the browser's own
 * codecs. Framework-free; the decoding and drawing functions need a browser (main thread or worker),
 * the planning and recognition functions run anywhere. See README.md.
 *
 * Kept as a pure barrel so callers importing only `oneAtATime` or `sniffBlob` do not pull
 * canvas decoding, rendering or encoding into their initial bundle.
 */

export { decodeBitmap } from './bitmap';
export {
  assertDecodedCovers,
  FORMAT_LABEL,
  SNIFF_BYTES,
  sniffBlob,
  type DecodedImage,
  type DecodeOptions,
} from './decode';
export {
  encodeCanvas,
  encoderQuality,
  ENCODE_INFO,
  ENCODE_TYPES,
  preferredEncodeType,
  type EncodeOptions,
  type EncodeType,
} from './encode';
export {
  applyMatrix,
  checkOutputSize,
  fitScale,
  MAX_SIDE,
  normalizeAngle,
  planRender,
  rotatedSize,
  type Fit,
  type RenderGeometry,
  type RenderPlan,
  type RotateCrop,
  type Size,
} from './geometry';
export { oneAtATime } from './queue';
export {
  convertImage,
  decodeImage,
  hasTransparency,
  prepareSvgBlob,
  renderToCanvas,
  type Converted,
  type ConvertOptions,
  type RenderOptions,
} from './render';
export { MIME_OF, sniffImageType, type ImageFormat, type SniffResult } from './sniff';
export {
  drawSmooth,
  halvingSteps,
  knownWritableImageTypes as knownEncodeTypes,
  LARGE_CANVAS_PIXELS,
  maxCanvasPixels,
  releaseCanvas,
  SMALL_CANVAS_PIXELS,
  stepDown,
  writableImageTypes as supportedEncodeTypes,
} from '@/lib/files';
