import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/redact-pdf', {
  // Opening a file.
  dropTitle: 'Drop a PDF to redact',
  dropHint: 'or choose a file. It is opened in this tab and never uploaded.',
  emptyTitle: 'Redact a PDF without uploading it',
  emptyText:
    'Draw boxes over what must go, or search for it. Each redacted page is saved as a picture, so the text under a box is removed, not covered.',
  opening: 'Opening the PDF…',
  loadingEditor: 'Loading the redaction desk…',
  protectedNote:
    'A protected PDF can be opened here with its password. Every page of its redacted copy is then saved as a picture, without the password.',
  protectedNotice:
    'This PDF is protected, so every page of the redacted copy is saved as a picture, without the protection.',

  // The document.
  documentTitle: 'Document',
  pageLabel: (page: number, total: number) => `Page ${page} of ${total}`,
  boxLabel: (number: number) => `Redaction ${number}`,
  drawHint: 'Drag across the page to draw a box over what must go.',
  drawHintTouch: 'Drag a finger across the page to draw a box. Turn drawing off to scroll.',
  drawMode: 'Draw boxes by dragging',
  drawModeHelp: 'Turn off to scroll the page with a finger. Boxes can still be moved.',
  addBox: 'Add a box',
  undo: 'Undo',
  clearPage: 'Clear this page',
  clearAll: 'Clear all boxes',
  removeSelected: 'Remove selected box',
  keysHelp:
    'A box can be dragged, resized from its handles, moved with the arrow keys (Shift for larger steps), resized with Alt and an arrow key, and removed with Delete.',
  summary: (boxes: number, pages: number) =>
    `${pluralize(boxes, 'redaction')} across ${pluralize(pages, 'page')} · redacted pages will be flattened so underlying text cannot be recovered`,
  summaryAll: (boxes: number, pages: number) =>
    `${pluralize(boxes, 'redaction')} across ${pluralize(pages, 'page')} · every page will be flattened to a picture`,
  summaryEmpty: 'No redactions yet.',
  summaryEmptyAll: 'No redactions yet · every page will be flattened to a picture',

  // Search.
  searchTitle: 'Find and mark',
  lookFor: 'Look for',
  kindText: 'Text I type',
  kindEmail: 'Email addresses',
  kindSsn: 'US Social Security numbers',
  kindNumber: 'Long numbers (8 digits or more)',
  query: 'Text to find',
  queryPlaceholder: 'A name, a number, a phrase',
  scope: 'In',
  scopePage: 'This page',
  scopeDocument: 'Whole document',
  matchCase: 'Match upper and lower case',
  markMatches: 'Mark matches',
  searching: (page: number, pages: number) => `Reading page ${page} of ${pages}…`,
  matchesMarked: (added: number, pages: number) =>
    `${pluralize(added, 'match', 'matches')} marked on ${pluralize(pages, 'page')}. Check each box before saving.`,
  matchesAlready: (found: number) =>
    `${pluralize(found, 'match', 'matches')} found, all marked already.`,
  noMatches: 'No matches found.',
  noMatchesScanned:
    'No matches found. Scanned pages hold pictures, not text: draw boxes on them by hand.',
  searchNote:
    'Search reads the text the PDF stores. A box is placed from each match’s position, so check that it covers the whole word, and widen it where it does not.',
  truncated: (most: number) => `Only the first ${most} matches were marked.`,

  // Options.
  optionsTitle: 'How to redact',
  fill: 'Box color',
  fillBlack: 'Black',
  fillWhite: 'White',
  label: 'Label in each box',
  labelPlaceholder: 'REDACTED',
  labelHelp: 'Optional. Painted into the picture where a box is large enough to hold it.',
  dpi: 'Resolution of flattened pages',
  dpiChoice: (dpi: number) => `${dpi} DPI`,
  dpiHelp: 'Higher is sharper and makes a larger file.',
  flattenAll: 'Flatten all pages',
  flattenAllHelp:
    'Saves every page as a picture, not only the redacted ones. Nothing but pixels is left in the file.',
  stripMetadata: 'Strip PDF metadata',
  stripMetadataHelp:
    'Leaves out the title, author and other document properties, which often repeat what was redacted.',

  // Saving.
  save: 'Apply redactions and save',
  saveAgain: 'Apply and save again',
  withShortcut: (label: string, keys: string) => `${label} (${keys})`,
  reading: 'Reading the PDF…',
  checking: 'Checking the pages that are kept…',
  flatteningPage: (done: number, total: number) => `Flattening page ${done} of ${total}…`,
  building: 'Writing the redacted PDF…',
  doneHeadline: (boxes: number, flattened: number) =>
    `Redacted: ${pluralize(boxes, 'box', 'boxes')} burned into ${pluralize(flattened, 'flattened page')}`,
  doneHeadlineNoBoxes: (flattened: number) => `${pluralize(flattened, 'page')} flattened`,
  doneDetailMixed: (kept: number) =>
    `${pluralize(kept, 'other page')} kept as ${kept === 1 ? 'it was' : 'they were'}.`,
  doneDetailAll: 'Nothing but pictures of the pages is left in the file.',
  alsoFlattened: (count: number) =>
    `${pluralize(count, 'more page')} had to be flattened too: ${count === 1 ? 'its' : 'their'} contents could not be checked for parts of the redacted pages.`,
  reducedPages: (count: number, dpi: number) =>
    `${pluralize(count, 'very large page')} drawn at ${dpi} DPI, the most this browser can draw.`,
  checkResult:
    'Open the saved file and look at each redacted page before you send it. What is still visible on a page is still in it.',
  suffix: 'redacted',

  // Errors.
  nothingToRedact: 'Draw a box over what must go first.',
  nothingToRedactDetail: 'Or turn on “Flatten all pages” to save the document as pictures.',
  enterQuery: 'Type the text to find first.',
  queryTooLong: (most: number) => `The text to find can be up to ${most} characters long.`,
  tooManyBoxes: (most: number) =>
    `A document can hold up to ${formatNumber(most, 0)} redaction boxes.`,
  noSuchPage: (page: number, pages: number) =>
    `There is no page ${page}: the document has ${pluralize(pages, 'page')}.`,
  missingPage: (page: number) => `Page ${page} was to be flattened but its picture is missing.`,
  badPicture: (page: number) => `The picture of page ${page} has no usable size.`,
  cannotVerify: (page: number) =>
    `Page ${page} could not be checked for parts of the redacted pages.`,
  cannotVerifyDetail: 'Turn on “Flatten all pages” and save again.',
  noCanvas: 'This browser could not create a drawing surface for the page.',
  noCanvasDetail: 'Close other tabs to free memory, or choose a lower resolution.',
  badResolution: 'Choose a resolution of 150, 200 or 300 DPI.',
});
