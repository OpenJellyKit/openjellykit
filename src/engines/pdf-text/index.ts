/**
 * The text layer of a PDF: read it with pdf.js, then rebuild lines,
 * paragraphs and headings from where each string sits. Used by the PDF to
 * text, PDF to HTML and PDF word counter tools, and (with the page geometry
 * below) the PDF table extractor. See README.md.
 */
export { extractPdfText, type ExtractOptions, type PdfText, type PdfTextPage } from './extract';
export {
  bodySize,
  groupBlocks,
  headingLevels,
  layoutLines,
  layoutText,
  streamText,
  tidyText,
  toRuns,
  type HeadingOptions,
  type TextBlock,
  type TextLine,
  type TextRun,
} from './layout';
export {
  findRules,
  multiply,
  placeRuns,
  type FoundRules,
  type Matrix,
  type PageView,
  type PathOps,
  type PlacedRun,
  type Rule,
  type RuleLimits,
} from './geometry';
export { readPageLayout, type PageLayout } from './page-layout';
