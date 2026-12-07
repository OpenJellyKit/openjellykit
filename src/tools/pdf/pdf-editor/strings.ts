import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-editor', {
  // Opening a file.
  dropTitle: 'Drop a PDF to edit',
  dropHint: 'or choose a file. It is opened in this tab and never uploaded.',
  emptyTitle: 'Edit a PDF without uploading it',
  emptyText:
    'Add text, highlights, drawings, shapes and whiteout boxes to any page, then save an edited copy. The file stays on this device.',
  trySample: 'Try a sample PDF',
  sampleFailed: 'The sample PDF could not be made in this browser.',
  opening: 'Opening the PDF…',
  loadingEditor: 'Loading the editor…',
  loadingFonts: 'Getting the fonts ready…',
  protectedNote:
    'A protected PDF can be opened here with its password, but not written into. Its edited copy is saved as page pictures with your edits on top, without the password.',
  flattenedNotice:
    'This PDF is protected, so the edited copy is saved as page pictures at 200 DPI with your edits on top, without the protection: its original text can no longer be selected or searched.',
  flattenedHelp:
    'To keep the text selectable, remove the protection first with the Unlock PDF tool, then edit that copy.',

  // The sample document.
  sampleName: 'sample-project-brief.pdf',
  sampleTitle: 'Project Brief',
  sampleSubtitle: 'Riverside Community Garden',
  sampleHeading1: 'Summary',
  sampleBody1:
    'The garden opens on the first Saturday of May.\nVolunteers meet at the north gate at 9:00 in the morning.\nPlease bring gloves, a water bottle and a hat.',
  sampleHeading2: 'Budget',
  sampleBody2:
    'Seeds and soil: 420.00\nTools and storage: 310.00\nSigns and paint: 95.00\nTotal: 852.00',
  sampleHeading3: 'Approval',
  sampleBody3: 'Approved by: ______________________\nDate: ______________________',
  samplePage2Title: 'Planting Plan',
  sampleHeading4: 'Beds',
  sampleHeading5: 'Care',
  sampleBody4:
    'Bed A: tomatoes, basil and marigolds\nBed B: carrots, onions and lettuce\nBed C: strawberries and thyme\nBed D: left empty for the school group',
  sampleBody5:
    'Watering rota: mornings on weekdays, evenings at weekends.\nCompost is turned on the last Sunday of each month.',
  sampleFooter: (page: number, total: number) => `Page ${page} of ${total}`,

  // Tools.
  toolsLabel: 'Editing tools',
  tool: 'Tool',
  toolSelect: 'Select',
  toolSelectLong: 'Select and move',
  toolText: 'Text',
  toolTextLong: 'Text: click the page to type',
  toolHighlight: 'Highlight',
  toolHighlightLong: 'Highlight: drag across the page',
  toolDraw: 'Draw',
  toolDrawLong: 'Draw freehand',
  toolShape: 'Shape',
  toolShapeLong: 'Shape: drag to draw one',
  toolWhiteout: 'Whiteout',
  toolWhiteoutLong: 'Whiteout: drag to cover an area',

  // History.
  historyLabel: 'History',
  undo: 'Undo',
  redo: 'Redo',
  clearPage: 'Clear this page',
  clearedPage: (count: number, page: number) =>
    `${pluralize(count, 'edit')} removed from page ${page}.`,

  // Options.
  optionsLabel: 'Options',
  font: 'Font',
  fontSans: 'Helvetica',
  fontSerif: 'Times',
  fontMono: 'Courier',
  fontSize: 'Text size',
  unitPoints: 'pt',
  points: (size: number) => `${size} pt`,
  bold: 'Bold',
  textColor: 'Text colour',
  highlightColor: 'Highlight colour',
  yellow: 'Yellow',
  green: 'Green',
  pink: 'Pink',
  blue: 'Blue',
  penColor: 'Pen colour',
  penWidth: 'Pen thickness',
  shape: 'Shape',
  shapeRect: 'Rectangle',
  shapeEllipse: 'Ellipse',
  shapeLine: 'Line',
  shapeArrow: 'Arrow',
  strokeColor: 'Outline colour',
  strokeWidth: 'Outline thickness',
  fill: 'Fill the shape',
  fillColor: 'Fill colour',
  whiteoutColor: 'Cover colour',
  black: 'Black',
  red: 'Red',
  navy: 'Blue',
  forest: 'Green',
  amber: 'Amber',
  white: 'White',
  cream: 'Cream',
  customColor: (label: string) => `${label}: custom`,
  addToPage: 'Add to page',
  editText: 'Edit text',
  remove: 'Remove',
  removeItem: (label: string) => `Remove ${label}`,
  hintSelect: 'Click an edit to select it. Drag to move it, or use the arrow keys.',
  hintSelectTouch: 'Tap an edit to select it, then drag to move it.',
  hintDraw: 'Draw on the page with the mouse, a finger or a pen.',

  // Kinds, as an edit is named on the page and in messages.
  labelText: (n: number) => `Text ${n}`,
  labelHighlight: (n: number) => `Highlight ${n}`,
  labelInk: (n: number) => `Drawing ${n}`,
  labelRect: (n: number) => `Rectangle ${n}`,
  labelEllipse: (n: number) => `Ellipse ${n}`,
  labelLine: (n: number) => `Line ${n}`,
  labelArrow: (n: number) => `Arrow ${n}`,
  labelWhiteout: (n: number) => `Whiteout ${n}`,
  textField: (label: string) => `${label}: type here`,
  textPlaceholder: 'Type here',

  // Pages and zoom.
  pagesLabel: 'Pages',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  pageSelect: 'Go to page',
  pageOption: (page: number, total: number, edits: number) =>
    edits > 0
      ? `Page ${page} of ${total} · ${pluralize(edits, 'edit')}`
      : `Page ${page} of ${total}`,
  editsHere: (count: number) => pluralize(count, 'edit'),
  editsHereLong: (count: number) => `${pluralize(count, 'edit')} on this page`,
  pageLabel: (page: number, total: number) => `Page ${page} of ${total}`,
  zoomLabel: 'Zoom',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  zoomFit: 'Fit',
  zoomFitLong: 'Fit the page to the width',
  zoomActual: '100%',
  zoomActualLong: 'Zoom to 100%',
  zoomValue: (percent: number) => `${percent}%`,
  documentTitle: 'Document',

  // Summary.
  summaryEmpty: 'No edits yet. Pick a tool above, then click or drag on the page.',
  summary: (edits: number, pages: number) =>
    `${pluralize(edits, 'edit')} across ${pluralize(pages, 'page')}`,

  // Saving.
  save: 'Download edited PDF',
  saveAgain: 'Save again',
  withShortcut: (label: string, keys: string) => `${label} (${keys})`,
  suffix: 'edited',
  reading: 'Reading the PDF…',
  drawingText: 'Preparing your text…',
  writing: 'Writing your edits into the PDF…',
  flatteningPage: (page: number, total: number) => `Drawing page ${page} of ${total}…`,
  savedHeadline: (edits: number, pages: number) =>
    `Edited: ${pluralize(edits, 'edit')} on ${pluralize(pages, 'page')}`,
  keptText: 'The original pages, their text and their links are unchanged underneath.',
  flattenedDetail: 'Saved as page pictures with your edits on top; the protection was not kept.',
  imageRuns: (count: number) =>
    `${pluralize(count, 'piece')} of text used characters the built-in PDF fonts do not have, and went in as ${count === 1 ? 'a picture' : 'pictures'} drawn with a font on this device.`,
  reducedPages: (count: number, dpi: number) =>
    `${pluralize(count, 'page')} too large for 200 DPI ${count === 1 ? 'was' : 'were'} drawn at a lower resolution, ${dpi} DPI at the least.`,
  hadDigitalSignature:
    'This PDF carried a digital signature. The edited copy is a changed file, so that signature no longer verifies in it. The original file is untouched.',
  whiteoutTitle: 'Whiteout covers, it does not remove',
  whiteoutNote:
    'A whiteout box hides what is under it, but that text is still inside the file and can be copied or searched. To remove information for good, use Redact PDF.',
  openRedact: 'Open Redact PDF',
  keysHelp:
    'Arrow keys move a selected edit (Shift for larger steps), Alt with an arrow resizes it, Delete removes it, Enter edits text. Ctrl or ⌘ with Z undoes, with Shift redoes.',

  // Problems.
  nothingToSave: 'There is nothing to save yet. Add text, a highlight, a drawing or a shape first.',
  tooManyEdits: (limit: number) =>
    `That is more than ${limit.toLocaleString('en-US')} edits. Save this copy, then carry on in it.`,
  textTooLong: (limit: number) =>
    `A text box holds up to ${limit.toLocaleString('en-US')} characters. Start another box for the rest.`,
  noSuchPage: (page: number, pages: number) =>
    `Page ${page} does not exist: the PDF has ${pluralize(pages, 'page')}.`,
  badDrawing: 'One of the edits could not be drawn. Remove it and try again.',
  badColor: (value: string) => `“${value}” is not a colour this tool can use.`,
  missingImage: 'A piece of text is missing its picture. Try saving again.',
});
