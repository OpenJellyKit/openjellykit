import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/images-to-pdf', {
  pageSize: 'Page size',
  sameAsImage: 'Same as each image',
  orientation: 'Orientation',
  auto: 'Match the image',
  portrait: 'Portrait',
  landscape: 'Landscape',
  fit: 'Placement',
  fitWhole: 'Fit the whole image',
  fillPage: 'Fill, trimming edges',
  fitHelp: 'Fill covers the space and trims what overhangs.',
  perPage: 'Images per page',
  margin: 'Margins',
  marginHelp: 'Also the gap between images when a page holds several.',
  mm: 'mm',
  makePdf: 'Make PDF',
  dropImages: 'Drop images here',
  dropHint:
    'JPG, PNG, HEIC, WebP, GIF or any image this browser opens. Reorder them with the arrows.',
  reading: (index: number, total: number) => `Reading image ${index} of ${total}…`,
  writing: 'Writing the PDF…',
  marginsTooLarge: 'The margins leave no room for the images. Make them smaller.',
  noImages: 'Add at least one image.',
  unreadable: (name: string) => `${name} could not be added as an image.`,
  tooManyPixels: (name: string, width: number, height: number, megapixels: number) =>
    `${name} is too large to add (${width} × ${height} pixels, more than ${megapixels} megapixels). Make it smaller first.`,
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
});
