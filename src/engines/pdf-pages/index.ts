/**
 * PDF page engine: reads a page selection a person typed, opens PDFs with
 * honest errors, and copies, reorders and rotates pages without re-encoding
 * them. See README.md for the API and the rules each function keeps.
 *
 * pdf-lib is imported inside the functions that need it, so importing this
 * module costs a page nothing until a PDF is actually opened.
 *
 * Only re-exports, each part in a module of its own: a tool that opens and
 * saves PDFs does not carry the page model or the page copier (about 3.3 KB
 * gzip), which only the tools that rearrange pages use.
 */
export type { PDFDocument } from 'pdf-lib';
export { assemblePages, copyPages, type PageRef } from './assemble';
export {
  composePages,
  selectTyped,
  writeDocuments,
  type ComposedPage,
  type SourceData,
} from './compose';
export {
  describePdf,
  normalizeRotation,
  openPdf,
  pdfFileName,
  rotatePages,
  savePdf,
  type PageFacts,
  type Rotation,
} from './open';
export {
  addSource,
  canRedo,
  canUndo,
  clearSplits,
  commit,
  createHistory,
  duplicateEntries,
  emptyPages,
  insertBlank,
  isChanged,
  isReordered,
  livePages,
  MAX_HISTORY,
  MAX_PAGE_SIDE,
  MIN_PAGE_SIDE,
  moveBefore,
  moveEntries,
  numberedPages,
  type Numbering,
  type PageEntry,
  type PageHistory,
  type PageList,
  type PlannedPage,
  planPages,
  positions,
  purgeRemoved,
  redo,
  removeEntries,
  replacePresent,
  restoreAll,
  restoreEntries,
  reverseEntries,
  type Scope,
  selectAll,
  selectedPages,
  selectNone,
  selectNumbers,
  selectOnly,
  selectParity,
  selectRangeTo,
  selectSource,
  sortToOriginal,
  splitParts,
  toggleRemoved,
  toggleSelected,
  toggleSplit,
  type Turn,
  turnEntries,
  undo,
} from './page-model';
export { MAX_SELECTION, parsePageRanges, type RangeOptions } from './ranges';
