import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const s = defineStrings('pdf/sign-pdf', {
  // Opening a file.
  dropTitle: 'Drop a PDF to sign',
  dropHint: 'or choose a file. It is opened in this tab and never uploaded.',
  emptyTitle: 'Sign a PDF without uploading it',
  emptyText:
    'Draw, type or upload your signature, place it on any page, and save a signed copy. The file stays on this device.',
  opening: 'Opening the PDF…',
  loadingEditor: 'Loading the signing desk…',
  protectedNote:
    'A protected PDF can be opened here with its password, but not written into. Its signed copy is saved as page pictures, without the password.',
  flattenedNotice:
    'This PDF is protected, so the signed copy is saved as page pictures at 200 DPI, without the protection: its text can no longer be selected or searched.',
  flattenedHelp:
    'To keep the text selectable, remove the protection first with the Unlock PDF tool, then sign that copy.',
  largeFile: (name: string) => `${name} is large. Pages may take a moment to appear.`,

  // Making a signature.
  signatureTitle: 'Your signature',
  mode: 'Make it by',
  modeDraw: 'Draw',
  modeType: 'Type',
  modeUpload: 'Upload',
  ink: 'Ink',
  inkBlack: 'Black',
  inkNavy: 'Navy blue',
  inkGrey: 'Dark grey',
  thickness: 'Pen thickness',
  padLabel: (strokes: number) =>
    strokes === 0
      ? 'Signature pad, empty. Draw with a mouse, finger or pen.'
      : `Signature pad with ${pluralize(strokes, 'stroke')}.`,
  padHint: 'Sign above the line with a mouse, finger or pen.',
  undo: 'Undo last stroke',
  redo: 'Redo stroke',
  clear: 'Clear the pad',
  strokes: (count: number) => pluralize(count, 'stroke'),
  nameLabel: 'Your name',
  namePlaceholder: 'Ada Lovelace',
  style: 'Style',
  styleScript: 'Script',
  styleHand: 'Handwritten',
  styleSerif: 'Classic italic',
  styleClean: 'Clean',
  stylePicker: 'Signature style',
  styleSample: 'Your name',
  styleNote:
    'Styles use fonts already on this device, so the same style can look different elsewhere. What you see here is what is saved.',
  chooseImage: 'Choose an image',
  replaceImage: 'Choose another image',
  imageInput: 'Signature image',
  imageHint: 'A PNG, JPG, WebP or HEIC of your signature, up to 25 MB.',
  imagePreview: 'Your uploaded signature',
  readingImage: 'Reading the image…',
  removeBackground: 'Remove light background',
  removeBackgroundHelp: 'Makes the paper of a scanned or photographed signature transparent.',
  addDate: 'Add date stamp',
  addDateHelp: 'Places today’s date under each signature you add. It can be moved on its own.',
  dateFormat: 'Date format',
  dateLong: 'Day, month in words, year',
  dateIso: 'Year-month-day',
  dateDayFirst: 'Day/month/year',
  dateMonthFirst: 'Month/day/year',
  longDate: (day: number, month: number, year: number) =>
    `${day} ${MONTHS[month - 1] ?? ''} ${year}`,

  // Placing.
  documentTitle: 'Document',
  pageLabel: (page: number, total: number) => `Page ${page} of ${total}`,
  addToPage: 'Add signature to page',
  placeHint: 'Click the page to place your signature there, or use the button.',
  placeHintTouch: 'Tap the page to place your signature there, then drag it into position.',
  signatureLabel: (number: number) => `Signature ${number}`,
  dateLabel: (number: number) => `Date ${number}`,
  placedTitle: 'Placed on the document',
  nothingPlaced: 'Nothing placed yet.',
  itemOnPage: (label: string, page: number) => `${label}, page ${page}`,
  removeItem: (label: string, page: number) => `Remove ${label} from page ${page}`,
  removeSelected: 'Remove selected',
  removeAll: 'Remove all',
  summary: (signatures: number, dates: number, pages: number) => {
    const parts = [pluralize(signatures, 'signature')];
    if (dates > 0) parts.push(pluralize(dates, 'date'));
    return `${parts.join(' and ')} on ${pluralize(pages, 'page')}.`;
  },
  summaryEmpty: 'No signature placed yet.',
  keysHelp:
    'A placed signature can be dragged, resized from a corner, moved with the arrow keys (Shift for larger steps), resized with Alt and an arrow key, and removed with Delete.',

  // Saving.
  save: 'Save signed PDF',
  saveAgain: 'Save again',
  withShortcut: (label: string, keys: string) => `${label} (${keys})`,
  reading: 'Reading the PDF…',
  embedding: 'Writing your signature into the PDF…',
  flatteningPage: (page: number, pages: number) => `Drawing page ${page} of ${pages}…`,
  savingFile: 'Saving…',
  signedHeadline: (signatures: number, pages: number) =>
    `Signed: ${pluralize(signatures, 'signature')} on ${pluralize(pages, 'page')}`,
  keptText: 'Text, links and every other page are as they were.',
  flattenedDetail: 'Saved as page pictures at 200 DPI.',
  reducedPages: (count: number, dpi: number) =>
    `${pluralize(count, 'very large page')} drawn at ${dpi} DPI, the most this browser can draw.`,
  suffix: 'signed',
  hadDigitalSignature:
    'This PDF carried a digital signature. Saving a copy rewrites the file, so that signature no longer verifies in the copy.',
  notCryptographic:
    'This places a picture of your signature on the page. It is not a certificate-based digital signature.',

  // Errors.
  noSignatureDrawn: 'Draw your signature on the pad first.',
  noNameTyped: 'Type your name first.',
  noImageChosen: 'Choose an image of your signature first.',
  nameTooLong: (most: number) => `A typed signature can be up to ${most} characters long.`,
  imageTooLarge: (name: string) => `${name} is too large for a signature image.`,
  imageTooLargeDetail: 'Choose a picture of 25 MB or less.',
  imageUnreadable: (name: string) => `${name} could not be opened as a picture.`,
  noInkFound: 'Nothing was left of the picture after its background was removed.',
  noInkFoundDetail:
    'Turn off “Remove light background”, or use a signature in dark ink on light paper.',
  blankImage: 'That picture is completely transparent.',
  nothingPlacedYet: 'Place your signature on a page first.',
  tooManyPlacements: (most: number) => `A document can hold up to ${most} placed items.`,
  noSuchPage: (page: number, pages: number) =>
    `There is no page ${page}: the document has ${pluralize(pages, 'page')}.`,
  missingImage: 'A placed signature has lost its picture. Remove it and place it again.',
  noCanvas: 'This browser could not create a drawing surface.',
});
