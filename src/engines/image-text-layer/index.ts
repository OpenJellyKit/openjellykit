/**
 * Image text layer engine: wraps, fits, places and draws text (and tiled stamps) on a canvas for
 * the tools that put words on pictures. Layout runs anywhere with any `Measure`; drawing needs a
 * canvas context. Framework-free. See README.md.
 */

export {
  anchorOf,
  fitText,
  graphemes,
  layoutText,
  MAX_TILES,
  measureBlock,
  placeBlock,
  POSITIONS,
  rotatedBounds,
  tileCenters,
  wrapText,
  type Anchor,
  type FitOptions,
  type FittedBlock,
  type Measure,
  type Point,
  type Position,
  type Size,
  type TextAlign,
  type TextBlock,
} from './layout';
export {
  canvasMeasure,
  drawTextLines,
  FONT_FAMILIES,
  fontFor,
  withRotation,
  type FontFamily,
  type FontStyle,
  type LinesBox,
  type TextStyle,
} from './draw';
