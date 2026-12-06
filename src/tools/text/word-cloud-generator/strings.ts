import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/word-cloud-generator', {
  inputTitle: 'Text',
  inputLabel: 'Text to make a cloud from',
  inputPlaceholderText: 'Paste an article, a speech, survey answers or a whole book',
  inputPlaceholderList: 'One word per line with its count, such as: privacy, 12',
  loadSample: 'Load a sample text',
  clearText: 'Clear the text',
  optionsTitle: 'Options',
  wordsTitle: 'Words',
  pictureTitle: 'Word cloud',

  source: 'Input',
  sourceText: 'Text',
  sourceList: 'Word, count list',
  stopWords: 'Leave out common English words',
  stopWordsHelp: 'Such as the, and, of, to, is, it.',
  numbers: 'Leave out numbers',
  minCount: 'Minimum count',
  maxWords: 'Most words',
  exclude: 'Words to leave out',
  excludePlaceholder: 'Separated by commas or spaces',
  shape: 'Shape',
  shapeSpiral: 'Spiral',
  shapeRectangle: 'Rectangle',
  shapeEllipse: 'Ellipse',
  shapeCircle: 'Circle',
  shapeDiamond: 'Diamond',
  rotation: 'Rotation',
  rotationNone: 'None',
  rotationSome: 'Some upright',
  rotationMixed: 'Mixed angles',
  scale: 'Size by count',
  scaleLinear: 'Linear',
  scaleSqrt: 'Square root',
  scaleLog: 'Logarithmic',
  scaleHelp: 'Linear makes the gap between common and rare words largest; logarithmic, smallest.',
  largest: 'Largest word',
  largestHelp: 'Height of the most frequent word, as a share of the picture’s shorter side.',
  palette: 'Colors',
  paletteOcean: 'Ocean',
  paletteSunset: 'Sunset',
  paletteForest: 'Forest',
  paletteBerry: 'Berry',
  paletteInk: 'Ink (for light backgrounds)',
  paletteChalk: 'Chalk (for dark backgrounds)',
  transparent: 'Transparent background',
  background: 'Background',
  font: 'Font',
  fontSans: 'Sans serif',
  fontSerif: 'Serif',
  fontMono: 'Monospace',
  bold: 'Bold',
  size: 'Picture size',
  sizeLandscape: '1200 × 630 (link preview)',
  sizeClassic: '800 × 600',
  sizeSquare: '1080 × 1080 (square)',
  sizePortrait: '1080 × 1350 (portrait)',
  sizeWide: '1920 × 1080 (widescreen)',

  shuffle: 'Shuffle',
  shuffleHint: 'Lays the same words out again in a new arrangement.',
  downloadPng: 'Download PNG',
  downloadSvg: 'Download SVG',
  emptyTitle: 'No words yet',
  emptyText: 'Paste some text, or load the sample, and the cloud appears here.',
  noWordsLeft:
    'No words are left after the filters. Lower the minimum count or leave out fewer words.',
  counting: 'Counting words',
  placing: 'Placing words',
  wordColumn: 'Word',
  countColumn: 'Count',
  shownColumn: 'In the picture',
  yes: 'Yes',
  yesSmaller: 'Yes, smaller than its count calls for',
  noDidNotFit: 'No, did not fit',
  pictureAlt: (count: number, top: string) =>
    plural(count, {
      one: `Word cloud of 1 word: ${top}.`,
      other: `Word cloud of ${formatNumber(count, 0)} words. The largest are ${top}.`,
    }),
  placedSummary: (placed: number, total: number) =>
    `${formatNumber(placed, 0)} of ${pluralize(total, 'word')} placed.`,
  notFit: (count: number) =>
    plural(count, {
      one: '1 word did not fit. Make the largest word smaller or the picture bigger to fit it.',
      other: `${formatNumber(count, 0)} words did not fit. Make the largest word smaller or the picture bigger to fit them.`,
    }),
  drawnSmaller: (count: number) =>
    plural(count, {
      one: '1 word had no room at the size its count calls for and is drawn smaller, so its size understates how often it appears. It is marked in the table.',
      other: `${formatNumber(count, 0)} words had no room at the size their counts call for and are drawn smaller, so their sizes understate how often they appear. They are marked in the table.`,
    }),
  countedSummary: (total: number, distinct: number) =>
    `${pluralize(total, 'word')} counted, ${formatNumber(distinct, 0)} different.`,
  tableNote: (shown: number, distinct: number) =>
    `The ${formatNumber(shown, 0)} most frequent of ${formatNumber(distinct, 0)} different words that passed the filters.`,
  badListLine: (line: number) => `Line ${formatNumber(line, 0)} is not a word followed by a count.`,
  badListDetail: 'Write one word per line, then a comma or a tab, then a number above zero.',
  noSegmenter:
    'This browser cannot split text into words. Update it to its current version and try again, or paste a word, count list instead.',
  lowContrast:
    'Some of these colors are hard to read on this background. Choose another palette or background.',
  tooManyLines: (max: number) =>
    `The list is too long. This tool takes up to ${formatNumber(max, 0)} lines.`,

  sample: `The library on the hill opened its doors in the spring, and the whole town came to see it. Children ran between the shelves while their parents read the notices about evening classes, reading groups and the new garden behind the building.

The librarian said the library is meant to be a quiet place to read, but also a place to meet, to learn and to share. Every Saturday there are stories for children, and every Tuesday a reading group meets to talk about one book. The garden will grow vegetables and flowers, and anyone who helps in the garden may take vegetables home.

Books, maps, music and old newspapers are free to borrow. The town paid for the building, volunteers painted the walls, and local artists gave paintings for the reading room. People say the library already feels like the heart of the town: a place for books, for stories, for learning and for neighbours.`,
});
