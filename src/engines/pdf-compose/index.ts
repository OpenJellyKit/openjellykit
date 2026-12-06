/**
 * pdf-compose: documents (headings, paragraphs, lists, code, quotes, tables,
 * images) laid out on pages and written as PDFs with real, selectable text.
 * See README.md.
 */
export {
  blockTexts,
  checkDocument,
  composePages,
  composePdf,
  drawImageInBox,
  embedImage,
  facesUsed,
  fontkitMetrics,
  openFont,
  MAX_CHARACTERS,
  MAX_IMAGES,
  MAX_PNG_PIXELS,
  orientationMatrix,
  outlineTree,
  sniffFont,
  type ComposeOptions,
  type ComposePagesOptions,
  type Composed,
  type ComposedPages,
  type DrawSetup,
  type FontLoader,
  type FontkitFont,
  type FontkitModule,
  type PagedDocument,
} from './draw';
export {
  allWinAnsi,
  cleanText,
  complexScripts,
  isWinAnsi,
  pickFace,
  SANS_FACES,
  SANS_FILES,
  type Face,
  type SansFace,
  type FontMetrics,
  type TextStyle,
} from './fonts';
export { domToBlocks, htmlToBlocks, tidyInlines, type HtmlOptions, type HtmlResult } from './html';
export { dataUrlBytes, imageBlock, jpegOrientation, type ImageInput } from './images';
export {
  breakLines,
  naturalWidths,
  prepareInlines,
  safeLink,
  type FlowStyle,
  type Line,
  type Piece,
  type Prepared,
} from './inline';
export {
  columnWidths,
  imageSize,
  layoutDocument,
  MAX_PAGES,
  pageText,
  placeLine,
  type Layout,
  type LaidOutPage,
  type OutlineEntry,
  type PlacedItem,
} from './layout';
export {
  PAGE_TOKEN,
  PAGES_TOKEN,
  type Alignment,
  type Block,
  type ImageBlock,
  type ImageFormat,
  type Inline,
  type ListItem,
  type Margins,
  type PageSetup,
  type TableCell,
} from './model';
export { mmToPoints, pageSetup, paperPoints, type PageOptions } from './setup';
export { loadVendorFont, plainTextToBlocks, type PlainTextOptions } from './text';
export { composeWorkerApi } from './worker-api';
