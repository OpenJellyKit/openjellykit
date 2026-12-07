import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/compare-pdfs', {
  // The two files.
  slotA: 'Original PDF (A)',
  slotB: 'Revised PDF (B)',
  dropA: 'Drop the original PDF',
  dropB: 'Drop the revised PDF',
  dropHint: 'Or drop both at once: the first becomes A, the second B.',
  opening: 'Opening…',
  fileFacts: (pages: number, size: string) => `${pluralize(pages, 'page')} · ${size}`,
  replace: 'Replace',
  replaceA: 'Replace the original PDF',
  replaceB: 'Replace the revised PDF',
  remove: 'Remove',
  removeA: 'Remove the original PDF',
  removeB: 'Remove the revised PDF',
  swap: 'Swap A ↔ B',
  clearBoth: 'Clear both',
  trySample: 'Try a sample pair',
  sampleFailed: 'The sample PDFs could not be made in this browser.',
  passwordNote:
    'The password only opens the file for comparing. Its pages are drawn and its text read on this device; nothing is saved.',
  emptyTitle: 'Add two PDFs to compare',
  emptyText:
    'Drop the original and the revised version of a contract, a report or a design proof. Both are compared on this device and never uploaded.',
  oneMoreA: 'Add the original PDF (A) to start comparing.',
  oneMoreB: 'Add the revised PDF (B) to start comparing.',
  loadingWorkbench: 'Loading the comparison view',

  // Options.
  mode: 'Compare',
  modeVisual: 'Visual diff',
  modeText: 'Text diff',
  view: 'View',
  viewHighlight: 'Highlight',
  viewSide: 'Side by side',
  viewSplit: 'Split',
  sensitivity: 'Sensitivity',
  sensitivityHelp:
    'Normal ignores the faint edge noise two exports of the same page can have. Exact counts every pixel that is not identical.',
  exact: 'Exact',
  normal: 'Normal',
  relaxed: 'Relaxed',
  scope: 'Scope',
  thisPage: 'This page',
  allPages: 'All pages',
  layout: 'Layout',
  inline: 'Inline',
  sideBySide: 'Side by side',
  ignoreCase: 'Ignore case',
  ignoreWhitespace: 'Ignore whitespace',
  changesOnly: 'Changes only',
  changedPagesOnly: 'Changed pages only',

  // Progress.
  readingText: (done: number, total: number) => `Reading text: page ${done} of ${total}`,
  comparingPage: (page: number, total: number) => `Comparing page ${page} of ${total}`,
  comparingText: 'Comparing the text',
  progressLabel: 'Comparing the two PDFs',
  stop: 'Stop',
  resume: 'Compare the rest',
  stopped: (done: number, total: number) =>
    `Stopped after ${done} of ${pluralize(total, 'page')}. The pages not compared yet are marked in the page strip.`,

  // Summary.
  summary: 'Summary',
  pagesLine: (a: number, b: number) => `A: ${pluralize(a, 'page')} · B: ${pluralize(b, 'page')}`,
  working: 'Comparing…',
  allSame: (pages: number) =>
    pages === 1
      ? 'The page matches: the same pixels at this sensitivity and the same text.'
      : `All ${pages} pages match: the same pixels at this sensitivity and the same text.`,
  someDiffer: (differing: number, pages: number) =>
    `${differing} of ${pluralize(pages, 'page')} ${differing === 1 ? 'differs' : 'differ'}.`,
  soFar: (differing: number) =>
    differing === 0
      ? 'No page compared so far differs.'
      : `${differing} ${differing === 1 ? 'page differs' : 'pages differ'} so far.`,
  statPages: 'Pages',
  statVisual: 'Looks different',
  statText: 'Text differs',
  statLines: 'Lines of text',
  pagesCount: (count: number) => pluralize(count, 'page'),
  pagesCountSoFar: (count: number) => `${pluralize(count, 'page')} so far`,
  lineTotals: (added: number, removed: number, changed: number) =>
    `+${added} added / −${removed} removed / ~${changed} changed`,
  notYet: 'Working…',
  extraInA: (count: number) => `${pluralize(count, 'extra page')} in A`,
  extraInB: (count: number) => `${pluralize(count, 'extra page')} in B`,

  // Page navigation.
  pages: 'Pages',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  nextChanged: 'Next changed page',
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
  noChangedPages: 'No page differs, so there is nothing to show with this filter on.',
  pillSame: (page: number) => `Page ${page}: no differences`,
  pillPending: (page: number) => `Page ${page}: not compared yet`,
  pillVisual: (page: number) => `Page ${page}: looks different`,
  pillText: (page: number) => `Page ${page}: text differs`,
  pillBoth: (page: number) => `Page ${page}: looks different and text differs`,
  pillOnlyA: (page: number) => `Page ${page}: only in the original PDF (A)`,
  pillOnlyB: (page: number) => `Page ${page}: only in the revised PDF (B)`,
  legendVisual: 'Looks different',
  legendText: 'Text differs',
  legendOnly: 'A or B: the page is in that PDF only',
  onlyA: 'A',
  onlyB: 'B',

  // Visual diff.
  visualTitle: (page: number) => `Visual diff: page ${page}`,
  drawing: 'Drawing the pages',
  share: (share: string) => `${share} of pixels changed`,
  shareNone: 'No pixels changed',
  percentValue: (value: string) => `${value}%`,
  underHundredth: 'under 0.01%',
  sizesDiffer: (a: string, b: string) => `Page sizes differ: A is ${a}, B is ${b}`,
  sizesDifferNote:
    'Both pages are laid on one white sheet from their top left corners, at the same scale, so the part one page lacks counts as changed where the other has ink.',
  sizeText: (width: string, height: string) => `${width} × ${height} pt`,
  onlyInA: (page: number, pagesB: number) =>
    `Page ${page} is only in the original PDF (A). The revised PDF has ${pluralize(pagesB, 'page')}.`,
  onlyInB: (page: number, pagesA: number) =>
    `Page ${page} is only in the revised PDF (B). The original PDF has ${pluralize(pagesA, 'page')}.`,
  noPageA: (page: number) => `No page ${page} in the original PDF`,
  noPageB: (page: number) => `No page ${page} in the revised PDF`,
  labelA: 'A · Original',
  labelB: 'B · Revised',
  mapAlt: (page: number, changed: string) =>
    `Difference map of page ${page}: ${changed} changed pixels in magenta over a faint grey copy of the original`,
  pageAltA: (page: number, name: string) => `Page ${page} of the original PDF, ${name}`,
  pageAltB: (page: number, name: string) => `Page ${page} of the revised PDF, ${name}`,
  captionA: (name: string, size: string) => `A · ${name} · ${size}`,
  captionB: (name: string, size: string) => `B · ${name} · ${size}`,
  splitLabel: 'Split position',
  splitGroup: (page: number) =>
    `Page ${page}: the original to the left of the divider, the revised to the right`,
  splitValue: (percent: number) => `Original on the left ${percent}%, revised on the right`,
  splitHint: 'Drag the divider, or focus it and use the arrow keys.',
  downloadDiff: 'Download page diff (PNG)',
  highlightLegend:
    'Magenta marks every pixel that differs; the rest is a faint copy of the original page.',

  // Text diff.
  textTitlePage: (page: number) => `Text diff: page ${page}`,
  textTitleAll: 'Text diff: all pages',
  textIdenticalPage: 'The text of this page is the same in both PDFs.',
  textIdenticalPageIgnoring: 'The text of this page is the same with the current settings.',
  textIdenticalAll: 'The two PDFs have the same text, from the first line to the last.',
  textIdenticalAllIgnoring: 'The text of the two PDFs is the same with the current settings.',
  textSummary: (added: number, removed: number, changed: number) =>
    `${pluralize(added, 'line')} added, ${removed} removed, ${changed} changed.`,
  noTextEither:
    'Neither PDF has text on its pages. Scanned pages are pictures of text: compare them with the visual diff, or make them searchable with OCR first.',
  noTextPage: 'This page has no text in either PDF.',
  pagedFallback:
    'The two texts differ in too many places to line up as one document, so each page is compared with the page of the same number.',
  hiddenLines: (count: number) => `${pluralize(count, 'unchanged line')} hidden`,
  truncated: (shown: number, total: number) =>
    `Showing the first ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} rows. Turn on "Changes only" or compare one page at a time to see the rest.`,
  dividerSame: (page: number) => `Page ${page}`,
  dividerBoth: (a: number, b: number) => `Original page ${a} · Revised page ${b}`,
  dividerOnlyA: (a: number) => `Original page ${a}`,
  dividerOnlyB: (b: number) => `Revised page ${b}`,
  diffLabel: 'Line-by-line comparison of the original and revised text',
  removedLabel: 'Removed',
  addedLabel: 'Added',
  changedFromLabel: 'Changed from',
  changedToLabel: 'Changed to',
  copyReport: 'Copy report',
  downloadMd: 'Download diff (.md)',
  downloadTxt: 'Download diff (.txt)',

  // The report.
  reportTitle: 'PDF comparison',
  reportOriginal: (name: string, pages: number) =>
    `Original (A): ${name} (${pluralize(pages, 'page')})`,
  reportRevised: (name: string, pages: number) =>
    `Revised (B): ${name} (${pluralize(pages, 'page')})`,
  reportDiffering: (differing: number, pages: number) =>
    `Pages that differ: ${differing} of ${pages}`,
  reportVisual: (count: number, sensitivity: string) =>
    `Pages that look different: ${count} (sensitivity: ${sensitivity})`,
  reportVisualPartial: (count: number, done: number, pages: number, sensitivity: string) =>
    `Pages that look different: ${count} of the ${done} compared by pixel, out of ${pages} (sensitivity: ${sensitivity})`,
  reportText: (count: number) => `Pages whose text differs: ${count}`,
  reportLines: (added: number, removed: number, changed: number) =>
    `Lines of text: ${added} added, ${removed} removed, ${changed} changed`,
  reportIgnoring: (what: string) => `Ignoring: ${what}`,
  reportIgnoreCase: 'case',
  reportIgnoreWhitespace: 'whitespace',
  reportPagesHeading: 'Pages',
  reportColumnPage: 'Page',
  reportColumnVisual: 'Visual',
  reportColumnText: 'Text',
  reportSame: 'same',
  reportPending: 'not compared',
  reportOnlyA: 'only in A',
  reportOnlyB: 'only in B',
  reportSizesDiffer: 'page sizes differ',
  reportTextCounts: (added: number, removed: number, changed: number) =>
    `+${added} −${removed} ~${changed}`,
  reportTextHeadingPage: (page: number) => `Text differences: page ${page}`,
  reportTextHeadingAll: 'Text differences: all pages',
  reportNoTextChanges: 'No differences in the text.',
  reportHidden: (count: number) => `${pluralize(count, 'unchanged line')} hidden`,
  reportTruncated: (shown: number, total: number) =>
    `Only the first ${shown} of ${total} rows are listed.`,
  reportPageLine: (page: number, visual: string, text: string) =>
    `Page ${page}: visual ${visual}; text ${text}`,

  // Failures.
  badPageSize: 'A page of this PDF has no usable size, so it cannot be drawn.',
  badPixels: 'The pages could not be compared: their pixels did not arrive whole.',
  pageFailed: (page: number) => `Page ${page} could not be drawn.`,

  // The sample pair.
  sampleNameA: 'service-agreement-v1.pdf',
  sampleNameB: 'service-agreement-v2.pdf',
  sampleTitle: 'Service Agreement',
  sampleHeading1: '1. Scope of work',
  sampleHeading2: '2. Confidentiality',
  sampleHeading3: '3. Fees and term',
  sampleA1:
    'The Supplier will design and build the customer portal described in Schedule A.\nWork starts on 1 March and the first release is due within 90 days.\nChanges to the scope are agreed in writing before any work on them begins.\nThe Client names one contact who can approve designs and releases.',
  sampleA2:
    'Each party keeps the other party’s information confidential.\nInformation is shared only with staff who need it to do the work.\nThis duty continues for three years after the agreement ends.\nIt does not cover information that is already public.',
  sampleA3:
    'The fee for the work is 48,000, invoiced in four equal parts.\nInvoices are payable within 30 days of the invoice date.\nEither party may end the agreement with 60 days’ written notice.\nLate payments carry interest at 4% a year.',
  sampleB1:
    'The Supplier will design, build and host the customer portal described in Schedule A.\nWork starts on 1 March and the first release is due within 120 days.\nChanges to the scope are agreed in writing before any work on them begins.\nThe Client names one contact who can approve designs and releases.\nHosting is provided for the first twelve months at no extra charge.',
  sampleB3:
    'The fee for the work is 52,500, invoiced in four equal parts.\nInvoices are payable within 14 days of the invoice date.\nEither party may end the agreement with 60 days’ written notice.',
  sampleFooter: (page: number, pages: number) => `Page ${page} of ${pages}`,
});
