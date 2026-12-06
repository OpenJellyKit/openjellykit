/**
 * Draws PDF pages as images and writes them back as a PDF: flattening,
 * grayscale and recolored copies. See README.md.
 */
export {
  grayPlane,
  grayscalePixels,
  invertPixels,
  lumaOf,
  parseHexColor,
  recolorPixels,
  type Rgb,
  type Rgba,
} from './pixels';
export {
  rasterizePdf,
  type RasterEncoding,
  type RasterizeOptions,
  type RasterizeProgress,
  type RasterizeResult,
} from './render';
export {
  CANVAS_PIXEL_LIMIT,
  CANVAS_SIDE_LIMIT,
  checkDpi,
  MAX_DPI,
  MIN_DPI,
  rasterSize,
  type RasterSize,
} from './size';
export { createRasterPdf, type PageImage, type RasterPdfWriter } from './writer';
