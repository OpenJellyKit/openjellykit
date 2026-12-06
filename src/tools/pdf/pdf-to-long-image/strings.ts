import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const n = (value: number) => formatNumber(value, 0);

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-to-long-image', {
  // Options
  width: 'Picture width',
  widthHelp: '1080 suits phones and chat apps. Every page is scaled to this width.',
  gap: 'Gap between pages',
  px: 'px',
  background: 'Background colour',
  backgroundHelp: 'Shows in the gaps, and beside a page narrowed to fit.',
  format: 'Save as',
  formatHelp: 'JPEG makes smaller files. PNG keeps text edges perfectly crisp but is larger.',
  quality: 'JPEG quality',
  pages: 'Pages',
  pagesPlaceholder: 'All pages, or e.g. 1-5, 8',
  pagesHelp: 'Leave empty for every page.',

  // Layout
  document: 'PDF',
  options: 'Options',
  result: 'Long image',
  dropTitle: 'Drop a PDF here',
  dropHint: 'One PDF. It is read on this device and never uploaded.',
  loadSample: 'Try a sample PDF',
  removeFile: 'Remove file',
  convert: 'Make long image',
  cancel: 'Cancel',
  downloadOne: 'Download image',
  downloadZip: 'Download parts (.zip)',
  emptyTitle: 'No image yet',
  emptyHint: 'Add a PDF, choose a width and make the image.',
  stale: 'The file or the options changed after this image was made. Make it again to apply them.',

  // Progress
  loadingEngine: 'Loading the PDF engine',
  measuring: (page: number, total: number) => `Measuring page ${page} of ${total}`,
  drawing: (page: number, total: number) => `Drawing page ${page} of ${total}`,
  saving: (part: number, parts: number) => `Saving picture ${part} of ${parts}`,
  zipping: 'Packing the pictures into a zip',

  // Report
  summaryOne: (pages: number, width: number, height: number) =>
    `Made one picture of ${pluralize(pages, 'page')}, ${n(width)} × ${n(height)} pixels.`,
  summaryParts: (pages: number, parts: number) =>
    `Made ${n(parts)} numbered pictures of ${pluralize(pages, 'page')}, in one zip.`,
  pagesStat: 'Pages',
  picturesStat: 'Pictures',
  sizeStat: 'Size',
  sizeValue: (width: number, height: number) => `${n(width)} × ${n(height)} px`,
  tallestValue: (width: number, height: number) => `${n(width)} × up to ${n(height)} px`,
  fileSize: 'File size',
  bytes: (count: number) => formatBytes(count),
  whySplit: (parts: number, height: number, width: number, side: number, megapixels: string) =>
    `One picture cannot hold the whole document in this browser: at ${n(width)} pixels wide a picture can be at most ${n(height)} pixels tall (${n(side)} a side and about ${megapixels} megapixels in all). So the pages were split between pages, never through one, into ${n(parts)} pictures numbered in reading order.`,
  partPages: (part: number, first: number, last: number) =>
    first === last ? `Picture ${part}: page ${first}` : `Picture ${part}: pages ${first}–${last}`,
  partsTitle: 'Pictures',
  shrunk: (pages: string, height: number) =>
    `Too tall for one picture at this width, so scaled down to ${n(height)} pixels tall and centred: page ${pages}.`,

  // The sample PDF
  sampleName: 'tide-pool-guide.pdf',
  sampleTitle: 'A pocket guide to tide pools',
  sampleSections:
    'Before you go\nCheck the tide table and arrive an hour before low water. Wear shoes with grip and keep one hand free on wet rock.\nWhat lives there\nAnemones close up when the water leaves them. Periwinkles graze the algae film, and small crabs hide under loose stones.\nLeave it as you found it\nTurn stones back the way they were, keep animals in their own pool, and take home photographs rather than shells.',
  sampleFooter: (page: number, total: number) => `${page} / ${total}`,

  // Errors
  noPages: 'This PDF has no pages.',
  tooManyPages: (count: number, max: number) =>
    `That selection has ${n(count)} pages; this tool stitches at most ${n(max)} at once.`,
  tooManyPagesDetail: 'Type a range of pages in the Pages box and make the rest separately.',
  pageHasNoSize: (page: number) => `Page ${page} has no usable size, so it cannot be drawn.`,
  badWidth: (min: number, max: number) =>
    `Choose a width from ${n(min)} to ${n(max)} pixels, as a whole number.`,
  badGap: (max: number) => `Choose a gap from 0 to ${n(max)} pixels, as a whole number.`,
  widthTooLarge: (width: number) => `This browser cannot draw a picture ${n(width)} pixels wide.`,
  widthTooLargeDetail: 'Choose a smaller width.',
  couldNotDraw: 'This browser could not draw a picture this large.',
  couldNotDrawDetail:
    'The device may be short of memory. Choose a smaller width, close other tabs and try again.',
  couldNotDrawPage: (page: number) => `This browser could not draw page ${page}.`,
  tooLarge: (limit: string) =>
    `The pictures passed ${limit}, more than this tool can hand over at once.`,
  tooLargeDetail: 'Choose a smaller width, JPEG instead of PNG, or fewer pages.',
});
