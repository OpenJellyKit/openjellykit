/**
 * File and image helpers for tools. Browser APIs only; nothing here uploads.
 *
 * Kept as a pure barrel over smaller modules so non-canvas callers (e.g. Dropzone,
 * PDF tools, archive tools) do not pull canvas scaling, readback probing or data-URL
 * decoding into their initial bundles.
 */
export {
  baseName,
  bytesToBlob,
  extensionOf,
  fileNameOf,
  filesFromDataTransfer,
  matchesAccept,
  mimeFromName,
  readBytes,
  readText,
  replaceExtension,
  uniqueNames,
  withSuffix,
  type OutputFile,
} from './files-basic';
export { dataUrlToBlob } from './files-data-url';
export {
  CANVAS_IMAGE_TYPES,
  knownWritableImageTypes,
  likelyWritableImageTypes,
  startsAs,
  writableImageTypes,
  type CanvasImageType,
} from './files-writable';
export {
  assertCanvasTrustworthy,
  canvasToBlob,
  context2d,
  createCanvas,
  createOrientedBitmap,
  decodeImage,
  drawableSize,
  drawSmooth,
  halvingSteps,
  LARGE_CANVAS_PIXELS,
  MAX_CANVAS_AREA,
  MAX_CANVAS_SIDE,
  maxCanvasPixels,
  PROBE_SIDE,
  probePattern,
  readbackAltered,
  releaseCanvas,
  renderScaled,
  resetCanvasPixels,
  resetCanvasTrust,
  resetOrientedBitmapSupport,
  SMALL_CANVAS_PIXELS,
  stepDown,
  type CanvasLike,
} from './files-canvas';
