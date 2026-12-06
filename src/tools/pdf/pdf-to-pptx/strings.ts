import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/pdf-to-pptx', {
  // Options
  resolution: 'Picture resolution',
  dpi96: '96 DPI: smallest file',
  dpi150: '150 DPI: sharp on screens and projectors',
  dpi220: '220 DPI: sharp when zoomed in',
  dpi300: '300 DPI: print quality, largest file',
  resolutionHelp: 'Higher resolution means sharper slides and a larger file.',
  format: 'Picture format',
  formatHelp:
    'JPEG makes much smaller files. PNG keeps text edges perfectly crisp but is often several times larger.',
  quality: 'JPEG quality',
  pages: 'Pages',
  pagesPlaceholder: 'All pages, or e.g. 1-5, 8',
  pagesHelp: 'Leave empty for every page.',

  // Layout
  document: 'PDF',
  options: 'Options',
  result: 'Presentation',
  dropTitle: 'Drop a PDF here',
  dropHint: 'One PDF. It is read on this device and never uploaded.',
  loadSample: 'Try a sample PDF',
  removeFile: 'Remove file',
  convert: 'Make presentation',
  cancel: 'Cancel',
  download: 'Download .pptx',
  picturesNotice:
    'Each slide holds a picture of its page. Text in the presentation cannot be edited, selected or searched.',
  emptyTitle: 'No presentation yet',
  emptyHint: 'Add a PDF, choose a resolution and make the presentation.',
  stale:
    'The file or the options changed after this presentation was made. Make it again to apply them.',

  // Progress
  loadingEngine: 'Loading the PDF engine',
  pageOf: (page: number, total: number) => `Picture of page ${page} of ${total}`,
  packing: 'Writing the presentation',

  // Report
  summary: (slides: number) =>
    `Made a presentation of ${pluralize(slides, 'slide')}, each a picture of a page.`,
  slides: 'Slides',
  slideSize: 'Slide size',
  slideSizeValue: (width: string, height: string) => `${width} × ${height} in`,
  fileSize: 'File size',
  bytes: (count: number) => formatBytes(count),
  pictures: 'Pictures',
  pictureValue: (format: string, dpi: number) => `${format} at ${dpi} DPI`,
  sizeRule:
    'The slide size follows the first page. Pages of another size or orientation are scaled to fit their slide and centred on white.',
  fittedPages: (count: number) =>
    `${pluralize(count, 'page')} of another size or orientation ${count === 1 ? 'was' : 'were'} fitted and centred.`,
  clampedSlide:
    'The first page is outside the slide sizes presentation programs accept (1 to 56 inches a side), so the slide was scaled into that range.',
  reducedPages: (pages: string) =>
    `Drawn at a lower resolution to stay within what this browser can draw: page ${pages}.`,
  notEditable:
    'The slides hold pictures, not text: to change the words, edit the PDF or retype them in the presentation.',
  inches: (value: number) => formatNumber(value, 2),

  // Text stored inside the file
  altText: (page: number, name: string) => `Page ${page} of ${name}`,
  pictureName: (page: number) => `Picture of page ${page}`,
  untitled: 'document.pdf',

  // The sample PDF
  sampleName: 'field-trip-briefing.pdf',
  sampleTitle: 'Coastal field trip',
  sampleSubtitle: 'Briefing for the survey team, spring term',
  samplePlanTitle: 'Plan for the day',
  samplePlan:
    'Meet at the harbour car park at 8:00\nTide-pool transects until low water at 11:40\nLunch and sample labelling at the visitor centre\nDune vegetation survey, back on the bus by 16:00',
  sampleKitTitle: 'Kit list (printed handout)',
  sampleKit:
    'Waterproof notebook and two pencils\nQuadrat frame, one per pair\nHand lens and sample bags\nBoots with grip; the rocks are slippery\nSun hat, water and a packed lunch',
  sampleFooter: (page: number) => `Page ${page}`,

  // Errors
  noPages: 'This PDF has no pages.',
  tooManyPages: (count: number, max: number) =>
    `That selection has ${formatNumber(count, 0)} pages; this tool makes at most ${formatNumber(max, 0)} slides at once.`,
  tooManyPagesDetail: 'Type a range of pages in the Pages box and make the rest separately.',
  pageHasNoSize: (page: number) => `Page ${page} has no usable size, so it cannot be drawn.`,
  badResolution: 'Choose a resolution from the list.',
  couldNotDraw: (page: number) => `This browser could not draw page ${page}.`,
  couldNotDrawDetail:
    'The device may be short of memory. Choose a lower resolution or JPEG, close other tabs and try again.',
  tooLarge: (limit: string) =>
    `The pictures passed ${limit}, more than one presentation made here can hold.`,
  tooLargeDetail: 'Choose a lower resolution, JPEG instead of PNG, or fewer pages.',
});
