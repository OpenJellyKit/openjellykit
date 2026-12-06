import { formatBytes, formatNumber } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. */
export const s = defineStrings('files/docx-viewer', {
  // Options
  pageBreaks: 'Page breaks',
  breaksAsSaved: 'As last saved',
  breaksManual: 'Manual only',
  headersFooters: 'Headers and footers',
  notes: 'Footnotes and endnotes',
  zoom: 'Zoom',
  fitWidth: 'Fit width',
  percent: (value: string) => `${value}%`,

  // Input and actions
  dropTitle: 'Drop a Word document (.docx)',
  dropHint: 'Or choose one. It is opened in this browser and never uploaded.',
  print: 'Print',
  close: 'Close document',
  cancel: 'Cancel',
  document: 'Document',
  documentLabel: (name: string) => `Pages of ${name}`,
  emptyTitle: 'No document open',
  emptyText: 'Choose a .docx file to read it here, page by page, and print it.',
  approximation:
    'Pages are an approximation: fonts this device lacks are replaced with similar ones, and page breaks can fall in other places than in a word processor.',

  // Progress
  checking: 'Checking the file',
  unpacking: 'Unpacking the document',
  reading: 'Reading the document',
  layingOut: 'Laying out the pages. A long document can take a while.',
  cancelled: 'Stopped. Choose the file again to open it.',

  // Readout
  pagesShown: (count: number, name: string) =>
    plural(count, {
      one: `${name}: 1 page shown.`,
      other: `${name}: ${formatNumber(count, 0)} pages shown.`,
    }),
  details: 'Details',
  pages: 'Pages',
  size: 'File size',
  sizeValue: (bytes: number) => formatBytes(bytes),
  pictures: 'Pictures',
  webLinks: 'Links to websites and email',
  webLinksHint: 'They open in a new tab, and only when you choose one.',
  count: (count: number) => formatNumber(count, 0),
  blockedLinks: (count: number) =>
    plural(count, {
      one: '1 link that was not a web or email address (it could have run script or opened a file) was disabled. Its text is still shown.',
      other: `${formatNumber(count, 0)} links that were not web or email addresses (they could have run script or opened files) were disabled. Their text is still shown.`,
    }),
  remoteParts: (count: number) =>
    plural(count, {
      one: '1 item the document links to outside the file (a picture, template or other part) was not loaded. Nothing is fetched from elsewhere.',
      other: `${formatNumber(count, 0)} items the document links to outside the file (pictures, templates or other parts) were not loaded. Nothing is fetched from elsewhere.`,
    }),
  removedStyles: (count: number) =>
    plural(count, {
      one: '1 style that pointed outside the file was removed.',
      other: `${formatNumber(count, 0)} styles that pointed outside the file were removed.`,
    }),
  embeddedHtml: (count: number) =>
    plural(count, {
      one: '1 embedded web page inside the document was not shown.',
      other: `${formatNumber(count, 0)} embedded web pages inside the document were not shown.`,
    }),
  notRendered:
    'Not shown: comments, the history of tracked changes (the text appears as if they were accepted), charts, SmartArt and embedded objects. Macros never run.',

  // Errors
  empty: (name: string) => `${name} is empty.`,
  legacyDoc: (name: string) =>
    `${name} is an older Word 97-2003 document (.doc), which this tool cannot read. Open it in your word processor and save it as a .docx document first.`,
  protectedOrLegacy: (name: string) =>
    `${name} is protected with a password, or is an older .doc document renamed. This tool cannot open either: save it from your word processor as a .docx document without a password.`,
  rtf: (name: string) =>
    `${name} is a Rich Text (RTF) file, not a Word document. Save it as .docx in your word processor first.`,
  notADocx: (name: string) => `${name} is not a Word document (.docx).`,
  spreadsheet: (name: string) => `${name} is a spreadsheet, not a Word document.`,
  presentation: (name: string) => `${name} is a presentation, not a Word document.`,
  openDocumentText: (name: string) =>
    `${name} is an OpenDocument text file (.odt), not a Word document. Save it as .docx in your word processor first.`,
  truncated: (name: string) =>
    `${name} is incomplete or damaged: its end is missing. Download or copy it again.`,
  damaged: (name: string) => `${name} is damaged and cannot be read.`,
  encryptedEntries: (name: string) =>
    `${name} contains encrypted parts, which this tool cannot read.`,
  tooManyParts: (name: string, max: number) =>
    `${name} is made of more than ${formatNumber(max, 0)} parts. A Word document has far fewer, so it is refused before it can exhaust the browser.`,
  unpacksTooLarge: (name: string, max: number) =>
    `${name} would unpack to more than ${formatBytes(max)}. That is far more than a Word document needs, so it is refused before it can exhaust the browser.`,
  textTooLarge: (name: string, max: number) =>
    `The text of ${name} unpacks to more than ${formatBytes(max)}, more than this tool can lay out in a browser tab.`,
  unsupportedCompression: (name: string) =>
    `${name} is packed in a way Word documents never use, so it cannot be read.`,
  renderFailed: (name: string) =>
    `${name} could not be laid out. It may be damaged, or use features this viewer does not support.`,
});
