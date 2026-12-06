/**
 * pptx-slides: PowerPoint .pptx files read into a neutral slide model, and
 * that model drawn as a PDF. See README.md.
 */
export {
  openPptx,
  MAX_LISTED_SLIDES,
  MAX_SHAPES,
  MAX_GROUP_DEPTH,
  type Presentation,
} from './reader';
export {
  presentationToPdf,
  placementMatrix,
  MAX_OUTPUT_PAGES,
  MAX_SELECTED_SLIDES,
  type NotesPlacement,
  type PdfOptions,
  type PdfResult,
  type SlideReport,
} from './pdf';
export {
  layoutText,
  LINE_HEIGHT,
  MIN_SHRINK,
  type PlacedPiece,
  type TextLayout,
} from './text-layout';
export { numberLabel } from './text-read';
export { MAX_ENTRIES, MAX_PART_BYTES, MAX_UNPACKED_BYTES, MAX_XML_BYTES } from './package';
export { buildPptx, deckParts, escapeXml, type DeckSpec, type SlideSpec } from './build';
export {
  FEATURES,
  type Alignment,
  type Background,
  type Box,
  type Bullet,
  type Crop,
  type Feature,
  type FeatureCounts,
  type ImageFormat,
  type ImageRef,
  type Paint,
  type PathCommand,
  type PictureItem,
  type Placement,
  type Rgb,
  type ShapeItem,
  type ShapePath,
  type Slide,
  type SlideItem,
  type Spacing,
  type Stroke,
  type TableCell,
  type TableItem,
  type TableRow,
  type TextFrame,
  type TextParagraph,
  type TextRun,
} from './model';
