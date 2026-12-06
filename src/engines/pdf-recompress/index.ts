/**
 * PDF recompression: make a PDF smaller without changing what it shows,
 * unless asked to. See README.md for the passes, what each is allowed to
 * touch, and the guarantees the results keep.
 *
 * Kept as a pure barrel so main-thread callers importing only `CANVAS_PIXEL_LIMIT`
 * do not bundle the recompression graph/image pipeline that runs in a worker.
 */

export { browserCodec, browserCodecAvailable } from './browser-codec';
export type { ImageCodec, RgbaImage, SkipReason } from './images';
export { readJpegInfo, type JpegInfo } from './jpeg-info';
export { CANVAS_PIXEL_LIMIT } from './limits';
export {
  inspectPdf,
  openRecompressSession,
  pdfFromPageImages,
  recompressPdf,
  reopenPageCount,
  type FlattenReport,
  type ImageOptions,
  type Outcome,
  type PageImage,
  type ProgressEvent,
  type RecompressOptions,
  type RecompressReport,
  type RecompressResult,
  type RecompressSession,
  type SessionOptions,
  type SessionResult,
  type Stage,
  type StructureOptions,
} from './recompress';
export type { ImageWeights, PageImageWeight } from './weights';
