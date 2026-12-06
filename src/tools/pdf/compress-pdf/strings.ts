import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/compress-pdf', {
  // Options
  method: 'Method',
  methodOptimize: 'Optimize',
  methodFlatten: 'Flatten pages',
  level: 'Compression',
  levelLossless: 'Lossless: structure only',
  levelLight: 'Light: images at 200 DPI',
  levelBalanced: 'Balanced: images at 150 DPI',
  levelStrong: 'Strong: images at 100 DPI',
  levelCustom: 'Custom',
  dpi: 'Resolution',
  dpiHelp: 'Pixels per inch kept at the size each image is drawn on the page.',
  flattenDpiHelp: 'Pixels per inch each page is drawn at.',
  quality: 'JPEG quality',
  removeThumbnails: 'Remove page thumbnails',
  removeThumbnailsHelp: 'Readers draw their own, so nothing visible changes.',
  mergeDuplicates: 'Store identical data once',
  mergeDuplicatesHelp: 'Repeated fonts, images and page content are kept as a single copy.',
  removeMetadata: 'Remove document metadata',
  removeMetadataHelp: 'Title, author, subject, keywords, dates and XMP data are deleted.',
  removePrivateData: 'Remove editing data',
  removePrivateDataHelp:
    'Private data some programs (such as Illustrator) keep for re-editing is deleted. Pages look the same.',
  removeAttachments: 'Remove attached files',
  removeAttachmentsHelp: 'Files attached to the PDF are deleted along with their icons.',
  removeJavaScript: 'Remove JavaScript',
  removeJavaScriptHelp:
    'Form calculations, validation and scripted buttons stop working. Plain links keep working.',

  // What each choice does
  explainLossless:
    'Lossless rewrites the file without changing a single pixel: it drops objects nothing uses and packs the rest into compressed object streams. Photo-heavy or scanned PDFs shrink little this way.',
  explainLight:
    'Light re-encodes photos as high-quality JPEG (85%) and reduces any with more detail than 200 DPI at the size they appear. The difference is hard to see, even in print.',
  explainBalanced:
    'Balanced keeps 150 DPI at 72% JPEG quality: sharp on screens and fine for office printing, and much smaller for photo-heavy files.',
  explainStrong:
    'Strong keeps 100 DPI at 55% JPEG quality, for email and reading on screen. Photos soften visibly when zoomed in or printed.',
  explainCustom: (dpi: number, quality: number) =>
    `Photos are kept at up to ${dpi} DPI at the size they appear, and re-encoded as JPEG at ${quality}% quality.`,
  explainSafe:
    'Text, vector drawings and fonts are never re-encoded. Images that are not plain RGB or gray pictures (CMYK, line art, masks, JPEG 2000) are left exactly as they are, and an image is replaced only when the new one is smaller.',
  explainFlatten:
    'Last resort: every page is redrawn as one JPEG picture. Text can no longer be selected, searched or copied, and links, form fields, bookmarks and attachments are lost. Use it for scans, or when nothing else helps.',

  // Input and actions
  dropTitle: 'Drop a PDF here',
  loadSample: 'Try a sample PDF',
  sampleName: 'sample-site-survey.pdf',
  clear: 'Clear',
  compress: 'Compress',
  compressAgain: 'Compress again',
  withShortcut: (action: string, keys: string) => `${action} (${keys})`,
  // The result bar: what was made, in the tool's own words.
  madeSmaller: (percent: number) =>
    percent >= 1 ? `PDF made ${percent}% smaller` : 'PDF made slightly smaller',
  sizeFromTo: (before: string, after: string) => `${before} → ${after}`,
  selectedFile: (name: string, size: string) => `${name} (${size})`,
  emptyTitle: 'No PDF yet',
  emptyText: 'Choose or drop a PDF. It is read on this device and never uploaded.',
  resultTitle: 'Report',
  outputSuffix: '-compressed',

  // Progress
  loadingEngine: 'Loading the PDF engine',
  reading: 'Reading the PDF',
  cleaning: 'Tidying the structure',
  imageOf: (done: number, total: number) => `Image ${done} of ${total}`,
  saving: 'Writing the new file',
  checking: 'Checking that the new file opens',
  drawingPage: (page: number, total: number) => `Drawing page ${page} of ${total}`,
  building: 'Building the new file',

  // Failures
  noBackgroundCanvas:
    'This browser cannot re-encode images in the background. Choose Lossless, which does not touch images.',
  noDrawingSurface: 'This browser could not create a drawing surface.',
  pageTooLarge: (page: number, width: number, height: number) =>
    `Page ${page} would be ${width} × ${height} pixels at that resolution, more than a browser can draw. Choose a lower resolution.`,

  // Report
  smaller: (percent: string, saved: string) => `${percent} smaller: ${saved} saved.`,
  notSmaller:
    'This PDF is already compact. The rewrite was not smaller, so the original is kept unchanged and there is nothing to download.',
  checkFailed:
    'The rewritten file did not reopen with the same number of pages, so the original is kept unchanged and there is nothing to download.',
  before: 'Before',
  after: 'After',
  saved: 'Saved',
  pagesChecked: (count: number) => `${pluralize(count, 'page')}, reopened and counted`,
  doneTitle: 'What was done',
  imagesRecompressed: 'Images re-encoded',
  imagesRecompressedValue: (count: number, reduced: number) =>
    reduced > 0 ? `${count}, of which ${reduced} reduced in size` : String(count),
  savedInImages: 'Saved in images',
  savedElsewhere: 'Saved by structure and clean-up',
  unusedObjects: 'Unused objects dropped',
  mergedStreams: 'Duplicate copies merged',
  metadataRemoved: 'Metadata',
  removed: 'Removed',
  thumbnailsRemoved: 'Page thumbnails removed',
  attachmentsRemoved: 'Attachments removed',
  scriptsRemoved: 'Scripts removed',
  privateDataRemoved: 'Editing data removed',
  pagesRedrawn: 'Pages redrawn as pictures',
  leftTitle: 'Images left as they were',
  reason: 'Reason',
  count: 'Images',
  noImages: 'No images were found on the pages.',
  losslessImages: (count: number) =>
    `${pluralize(count, 'image')} left untouched: Lossless does not re-encode images.`,
  signedWarning:
    'This PDF declares digital signatures. Any rewrite, this one included, makes them invalid: keep the original wherever the signature matters.',
  flattenedWarning:
    'Text in the new file can no longer be selected or searched, and its links, form fields and bookmarks are gone.',
  reasonColourSpace: 'Colour space kept as is (CMYK, indexed, spot colours, Lab)',
  reasonEncoding: 'Stored in a format kept as is (JBIG2, JPEG 2000, fax, LZW)',
  reasonBitDepth: 'Not 8 bits per sample (line art, 16-bit)',
  reasonMask: 'Used as a mask for something else',
  reasonMasking: 'Has a mask or transparency key that must stay exact',
  reasonDecodeArray: 'Has a remapped or inverted colour range',
  reasonTooLarge: 'Too many pixels to decode safely in a browser',
  reasonUnusualJpeg: 'Unusual JPEG (rotation flag, rare coding)',
  reasonUnreadable: 'Could not be decoded here',
  reasonNotSmaller: 'Already smaller than a re-encoded copy',

  // The sample document
  sampleTitle: 'Site survey: north field',
  sampleAuthor: 'Survey team',
  sampleLine1: 'Overview photograph taken from the access road.',
  sampleLine2: 'The photo is stored with far more pixels than the page needs.',
  sampleLine3: 'Compressing reduces it to the size it is printed at.',
  sampleSecondPage: 'Appendix: the same photograph, shown smaller.',
});
