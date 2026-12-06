import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/compress-pdf-to-size', {
  // Options
  targetKb: 'Target size',
  targetKbHelp:
    'In kilobytes of 1,024 bytes: 1024 KB is 1 MB. The file must come out at or under it.',
  allowPictures: 'Allow turning pages into pictures if nothing else fits',
  allowPicturesHelp:
    'Last resort, off unless you turn it on. Text stops being selectable and searchable, links and form fields are lost, and screen readers get nothing.',
  quickTargets: 'Common targets',
  targetNow: (label: string, bytes: string) => `Target: ${label} (${bytes} bytes).`,
  sizeKb: (kb: number) => `${kb.toLocaleString('en')} KB`,
  sizeMb: (mb: number) => `${mb.toLocaleString('en')} MB`,

  // What a run will do
  explainOrder: (steps: number, attempts: number) =>
    `First a lossless clean-up that changes no pixel. If that is not enough, embedded images are re-encoded, searching ${steps} settings from gentle to harsh for the gentlest that fits: at most ${attempts} attempts in all. Text, fonts and drawings are never re-encoded.`,
  explainPicturesOff:
    'If the images cannot get the file under the target, you are told how close it came and offered the smallest file, marked as over the target.',
  explainPicturesOn:
    'Pictures are allowed: only if no image setting fits, every page is redrawn as one JPEG picture. Text in that file can no longer be selected, searched or copied, links, form fields and bookmarks are lost, and screen readers find nothing to read.',
  alreadyBeforeRun: (size: string, target: string) =>
    `This file is ${size}, already at or under the ${target} target.`,

  // Input and actions
  dropTitle: 'Drop a PDF here',
  loadSample: 'Try a sample PDF',
  sampleName: 'sample-harbour-report.pdf',
  clear: 'Clear',
  run: 'Compress to target',
  cancel: 'Cancel',
  downloadFits: (size: string) => `Download (${size})`,
  downloadOver: (size: string) => `Download anyway (${size}, over the target)`,
  selectedFile: (name: string, size: string) => `${name} (${size})`,
  emptyTitle: 'No PDF yet',
  emptyText: 'Choose or drop a PDF and set a target. It is read on this device and never uploaded.',
  resultTitle: 'Result',
  suffixUnder: (label: string) => `-under-${label}`,
  suffixSmallest: '-smallest',

  // Progress
  loadingEngine: 'Loading the PDF engine',
  reading: 'Reading the PDF',
  cleaning: 'Finding the images on each page',
  attemptOf: (attempt: number, most: number, step: string) =>
    `Attempt ${attempt} of at most ${most}: ${step}`,
  imageOf: (attempt: number, most: number, done: number, total: number) =>
    `Attempt ${attempt} of at most ${most}: image ${done} of ${total}`,
  saving: (attempt: number, most: number) =>
    `Attempt ${attempt} of at most ${most}: writing and checking the file`,
  drawingPage: (attempt: number, most: number, page: number, total: number) =>
    `Attempt ${attempt} of at most ${most}: drawing page ${page} of ${total}`,
  building: (attempt: number, most: number) =>
    `Attempt ${attempt} of at most ${most}: building the file from pictures`,

  // Failures
  targetInvalid: 'Enter a target size above zero, in KB.',
  targetTooLarge: 'That target is larger than any file this tool can read. Enter a smaller size.',
  tooManyPages: (count: number, most: number) =>
    `This PDF has ${count.toLocaleString('en')} pages. This tool takes up to ${most.toLocaleString('en')}: split it first.`,
  noBackgroundCanvas:
    'This browser cannot re-encode images in the background, so images cannot be made smaller here. Try a current version of Chrome, Edge, Firefox or Safari.',
  noDrawingSurface: 'This browser could not create a drawing surface.',

  // Steps
  stepLossless: 'Lossless clean-up (no pixel changed)',
  stepImages: (dpi: number, quality: number) => `Images at up to ${dpi} DPI, ${quality}% JPEG`,
  stepPictures: (dpi: number, quality: number) =>
    `Pages as pictures at ${dpi} DPI, ${quality}% JPEG`,

  // Summary
  alreadyUnder: (size: string, target: string) =>
    `Already under the target: this PDF is ${size} and the target is ${target}. Nothing was changed.`,
  metLossless: (before: string, after: string, target: string) =>
    `Fits: ${before} became ${after}, under the ${target} target, by lossless clean-up alone. No pixel was changed.`,
  metImages: (before: string, after: string, target: string, step: string) =>
    `Fits: ${before} became ${after}, under the ${target} target. Gentlest setting that fits: ${step}.`,
  metPictures: (before: string, after: string, target: string, step: string) =>
    `Fits only as pictures: ${before} became ${after}, under the ${target} target. ${step}.`,
  missed: (target: string, smallest: string) =>
    `Target not reached: the smallest this tool could make is ${smallest}, still over ${target}.`,
  missedNothing: (target: string, size: string) =>
    `Target not reached, and nothing smaller was made: every attempt came out at or above the original ${size}, so the ${target} target is out of reach here.`,

  // Sizes
  size: 'Size',
  before: 'Before',
  after: 'After',
  target: 'Target',
  exactBytes: (bytes: string) => `${bytes} bytes`,
  underBy: (difference: string, bytes: string) => `${bytes}; under the target by ${difference}`,
  overBy: (difference: string, bytes: string) => `${bytes}; over the target by ${difference}`,

  // How it got there
  howTitle: 'How it got there',
  settingUsed: 'Setting used',
  imagesRecompressed: 'Images re-encoded',
  imagesRecompressedValue: (count: number, of: number, reduced: number) =>
    reduced > 0
      ? `${count.toLocaleString('en')} of ${of.toLocaleString('en')}, ${reduced.toLocaleString('en')} of them reduced in pixels`
      : `${count.toLocaleString('en')} of ${of.toLocaleString('en')}`,
  pages: 'Pages, reopened and counted',
  attempts: 'Attempts',
  attemptsValue: (count: number, most: number) => `${count} of at most ${most}`,
  attemptsTitle: 'Every attempt, in order',
  colAttempt: '#',
  colSetting: 'Setting',
  colSize: 'Size',
  colResult: 'Result',
  resultFits: 'Fits',
  resultOver: 'Over the target',
  resultNotSmaller: 'Not smaller than the original',

  // Which pages carry the weight
  weightTitle: 'Which pages carry the image data',
  colPage: 'Page',
  colImages: 'Images',
  colBefore: 'Before',
  colAfter: 'After',
  colShare: 'Share',
  heaviestOnly: (shown: number, total: number) =>
    `Showing the ${shown} pages with the most image data, heaviest first, out of ${total.toLocaleString('en')}.`,
  weightHow: (total: string) =>
    `Sizes are the stored image data each page carries (images and their transparency masks), ${total} in all before. Text, fonts and drawings are not counted. Share is each page's part of that total.`,
  sharedHow: (count: number) =>
    `${pluralize(count, 'image')} ${count === 1 ? 'appears' : 'appear'} on more than one page: each is counted once, on the first page that carries it.`,
  picturesWeightHow: 'After: each page is now a single picture, and its size is shown.',

  // When the target was not reached
  noImages:
    'This PDF has no images on its pages: it is text, fonts and drawings, which re-encoding images cannot touch. A text-only PDF shrinks only by the lossless clean-up.',
  imagesFixed: (count: number) =>
    `${pluralize(count, 'image')} on these pages, none of a kind this tool re-encodes safely (CMYK, JBIG2, JPEG 2000, masks, unusual JPEGs): they are left exactly as they are.`,
  floorAbove: (other: string, target: string) =>
    `Everything but the images (text, fonts, drawings and structure) takes ${other} on its own, more than ${target}: no image setting can get under the target.`,
  imagesStillTake: (images: string, other: string) =>
    `In the smallest file that keeps its text, images still take ${images} and everything else ${other}. The table shows which pages carry the images.`,
  tryPictures:
    'To go lower, allow turning pages into pictures above and run again. That file loses selectable and searchable text, links and form fields, and screen readers get nothing from it.',
  picturesMissed:
    'Pages as pictures were tried too, at the lowest resolution offered, and were still over the target.',
  picturesTooManyPages: (most: number) =>
    `Turning pages into pictures is offered for documents of up to ${most} pages.`,
  splitHint:
    'Removing pages, or splitting the document into parts that each fit, is the other way down.',
  offeredOver: (target: string) =>
    `The file offered below is the smallest made, and it is over the ${target} target. It is not padded, cut or damaged to look smaller.`,
  alreadyNote: 'There is nothing to download: your file already fits as it is.',
  noImagesShort: 'No images were found on the pages.',
  picturesWarning:
    'Every page of this file is a picture: text cannot be selected, searched or copied, links, form fields and bookmarks are gone, and screen readers find nothing to read. Keep the original wherever that matters.',
  signedWarning:
    'This PDF declares digital signatures. Any rewrite, this one included, makes them invalid: keep the original wherever the signature matters.',

  // The sample document
  sampleTitle: 'Harbour inspection report',
  samplePage1: 'Harbour inspection: overview',
  samplePage2: 'Detail: east breakwater',
  samplePage3: 'Notes and findings',
  sampleBody:
    'Photographs taken during the morning inspection. Each is stored with more pixels than the page needs, which is why this file is larger than its content.',
});
