/**
 * PDF stamping engine: draws lines of text (page numbers, dates, headers,
 * footers, watermarks) onto the pages of an open pdf-lib document, upright as
 * each page is displayed and on top of its content. See README.md.
 *
 * Text a standard PDF font can draw is written as real, selectable text.
 * Anything else (Cyrillic, Greek, CJK, Arabic, emoji…) is drawn by a
 * `Rasterizer` and embedded as an image, so every script works without a font
 * file. pdf-lib is imported inside the functions that need it.
 */
export { ANCHORS, placeAt, tileCenters, toPageSpace, viewSize } from './geometry';
export type { Anchor, Box, LineBox, Placement, Size } from './geometry';
export {
  DATE_FORMATS,
  cleanStampText,
  expandTokens,
  formatCalendarDate,
  isStandardText,
  localCalendarDate,
  nonStandardCharacters,
  parseCalendarDate,
  splitRuns,
} from './text';
export type { CalendarDate, DateFormat, TextRun } from './text';
export { rasterizeWithCanvas } from './raster';
export {
  MAX_STRETCH,
  MIN_STRETCH,
  fitWord,
  invisibleText,
  isolatePageContent,
  writeInvisibleText,
} from './invisible';
export type { InvisibleReport, InvisibleWord } from './invisible';
export { MAX_TILES, mmToPoints, parseHexColor, stampPages } from './stamp';
export type { RasterRun, Rasterizer, Stamp, StampOptions, StampReport, StampStyle } from './stamp';
