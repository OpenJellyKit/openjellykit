import { formatBytes, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pptx-to-pdf', {
  // Options
  slides: 'Slides',
  slidesPlaceholder: 'All, or e.g. 1-3, 5, 8-',
  slidesHelp: 'Leave empty for every slide. Slides are numbered as in PowerPoint.',
  hidden: 'Include hidden slides',
  hiddenHelp: 'Hidden slides are left out unless this is on or you name them in Slides.',
  notes: 'Speaker notes',
  notesNone: 'Leave out',
  notesAfter: 'After each slide',
  notesEnd: 'At the end',
  notesHeading: (slide: number) => `Notes on slide ${slide}`,

  // Layout
  presentation: 'Presentation',
  options: 'Options',
  result: 'PDF',
  dropTitle: 'Drop a PowerPoint file here',
  dropHint: 'One .pptx file, or click to choose',
  loadSample: 'Try a sample presentation',
  removeFile: 'Remove the presentation',
  fileSize: (bytes: number) => formatBytes(bytes),
  convert: 'Convert to PDF',
  cancel: 'Cancel',
  download: 'Download PDF',
  reading: 'Reading the presentation…',
  loadingFonts: 'Loading fonts…',
  drawing: (done: number, total: number) => `Drawing slide ${done} of ${total}…`,
  emptyTitle: 'No PDF yet',
  emptyHint:
    'Add a .pptx file and convert it. Text, pictures, simple shapes and tables are drawn where the slides put them.',
  stale: 'The file or the options changed after this PDF was made. Convert again to update it.',
  summary: (slides: number, pages: number, bytes: number) =>
    `${pluralize(slides, 'slide')} converted: ${pluralize(pages, 'page')}, ${formatBytes(bytes)}.`,
  previewAlt: (pages: number) => `Preview of page 1 of ${pages}`,
  previewFailed: 'The preview could not be drawn in this browser. The PDF itself is unaffected.',

  // The report of what was not drawn
  reportTitle: 'What was not drawn',
  reportWhat: 'Not drawn, or drawn differently',
  reportWhere: 'Slides',
  allDrawn:
    'Nothing on these slides was left out. Text is set in Liberation Sans, so lines can break in different places than in PowerPoint.',
  someLeftOut:
    'Some content could not be drawn. The table lists it by slide; text is set in Liberation Sans, so lines can break in different places than in PowerPoint.',
  chart: (count: number) => `${pluralize(count, 'chart')}, not drawn`,
  smartArt: (count: number) => `${pluralize(count, 'SmartArt graphic')}, not drawn`,
  gradientFill: (count: number) =>
    `${pluralize(count, 'gradient fill')}, each drawn in its first colour`,
  patternFill: (count: number) => `${pluralize(count, 'pattern fill')}, drawn in one colour`,
  wordArt: (count: number) => `${pluralize(count, 'WordArt effect')}, text drawn plain`,
  shadow: (count: number) => `${pluralize(count, 'shadow')}, not drawn`,
  effect: (count: number) => `${pluralize(count, 'glow, reflection or 3-D effect')}, not drawn`,
  animation: (count: number) =>
    `${pluralize(count, 'animated shape')}, drawn where the slide places them, without the animation`,
  transition: (count: number) => `${pluralize(count, 'slide transition')}, not kept`,
  video: (count: number) => `${pluralize(count, 'video')}, shown as a still picture`,
  audio: (count: number) => `${pluralize(count, 'sound')}, left out`,
  equation: (count: number) =>
    `${pluralize(count, 'equation')}, drawn from a stored picture or left out`,
  vectorPicture: (count: number) => `${pluralize(count, 'EMF or WMF picture')}, not drawn`,
  otherPicture: (count: number) =>
    `${pluralize(count, 'picture')} in a format this browser could not convert (such as TIFF), not drawn`,
  linkedPicture: (count: number) =>
    `${pluralize(count, 'linked picture')} stored outside the file, not drawn`,
  damagedPicture: (count: number) => `${pluralize(count, 'damaged or missing picture')}, not drawn`,
  embeddedObject: (count: number) =>
    `${pluralize(count, 'embedded object')}, shown as its picture if it has one`,
  unsupportedShape: (count: number) =>
    `${pluralize(count, 'shape')} of a kind this tool cannot draw (text kept)`,
  tableStyle: (count: number) =>
    `${pluralize(count, 'table style')} missing from the file, drawn as a plain grid`,
  embeddedFont: (count: number) =>
    `${pluralize(count, 'embedded font')}, replaced by Liberation Sans`,
  wholeDeck: 'Whole presentation',
  missingCharacters: (characters: string) =>
    `Characters no font here can draw, left out: ${characters}`,
  range: (first: number, last: number) => `${first}–${last}`,
  list: (items: readonly string[]) => items.join(', '),

  // Errors
  badRange: (spec: string, count: number) =>
    `“${spec}” is not a choice of slides in this presentation, which has ${pluralize(count, 'slide')}. Use slide numbers and dashes, such as 1-3, 5, 8-.`,
  allHidden:
    'Every slide chosen is hidden. Turn on “Include hidden slides”, or name the slides you want.',

  // The sample presentation
  sampleName: 'sample-presentation.pptx',
  sampleTitle: 'Quarterly update',
  sampleSubtitle: 'A sample deck, built in your browser',
  sampleAgendaTitle: 'This quarter',
  sampleAgenda1: 'Revenue up 12% on last quarter',
  sampleAgenda2: 'Two new regions opened',
  sampleAgenda3: 'Support replies within four hours',
  sampleAgenda4: 'Next: a lighter, faster app',
  sampleNote1: 'Open with the revenue figure, then pause for questions.',
  sampleNote2: 'Mention the regional teams by name.',
  sampleTableTitle: 'Results by region',
  sampleRegion: 'Region',
  sampleRevenue: 'Revenue',
  sampleChange: 'Change',
  sampleNorth: 'North',
  sampleNorthRevenue: '€1.2 m',
  sampleNorthChange: '+8%',
  sampleSouth: 'South',
  sampleSouthRevenue: '€0.9 m',
  sampleSouthChange: '+15%',
  sampleOsaka: 'Ōsaka office',
  sampleOsakaRevenue: '€0.4 m',
  sampleOsakaChange: 'new',
  sampleCallout: 'Ahead of plan',
});
