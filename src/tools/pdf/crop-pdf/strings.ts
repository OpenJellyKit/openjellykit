import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/crop-pdf', {
  mode: 'Crop',
  auto: 'To the content',
  amounts: 'By amounts',
  unit: 'Unit',
  mm: 'mm',
  inches: 'in',
  points: 'pt',
  padding: 'Space to keep around the content',
  same: 'Same crop on every page',
  sameHelp: 'Trims every page by the same amounts: only what is blank on all of them.',
  tolerance: 'Treat as blank up to',
  toleranceHelp:
    'How far from pure white a pixel can be and still count as blank. Raise it for grey scans.',
  top: 'Top',
  right: 'Right',
  bottom: 'Bottom',
  left: 'Left',
  nothingToCrop: 'Enter an amount to trim from at least one side.',
  allBlank: 'No content was found on any page, so there is nothing to crop to.',
  allBlankDetail: 'Choose By amounts to trim a set distance instead.',
  leavesNothing: (page: number) => `Cropping page ${page} by that much would leave nothing.`,
  leavesNothingDetail: 'Use smaller amounts.',
  wrongCount: 'The detected content does not match the pages of this PDF.',
  noCanvas: 'This browser could not create a drawing surface to look for content.',
  action: 'Crop',
  zipName: 'cropped-pdfs.zip',
  dropTitle: 'Drop PDFs here',
  reading: 'Reading PDF',
  loadingEngine: 'Loading PDF engine',
  scanning: (page: number, total: number) => `Finding content on page ${page} of ${total}`,
  cropping: 'Cropping pages',
  pageCount: (count: number) => pluralize(count, 'page'),
  suffix: 'cropped',
});
