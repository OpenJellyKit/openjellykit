import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/combine-pdf-and-images', {
  action: 'Combine into one PDF',
  dropTitle: 'Drop PDFs and images here',
  dropHint: 'PDF, JPG, PNG and WebP files in any mix. Put them in order in the list.',

  pageSize: 'Size of image pages',
  matchPdf: 'Same as the PDF page before it',
  a4: 'A4',
  letter: 'US Letter',
  imageSize: 'Exactly the image’s size',
  pageSizeHelp: 'Uses the nearest PDF page before the image, else the first one after it, else A4.',
  turnToFit: 'Turn the page to suit the image',
  turnToFitHelp: 'A landscape image gets a landscape page of the same paper size.',
  margin: 'Margin around images',
  marginHelp: 'The image is fitted inside the margin, proportions kept.',
  millimetres: 'mm',

  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  pdfInfo: (pages: number) => `PDF, ${pluralize(pages, 'page')}`,
  imageInfo: (format: string, width: number, height: number) =>
    `${format}, ${width.toLocaleString('en')} × ${height.toLocaleString('en')} px`,

  preparing: (name: string) => `Preparing ${name}`,
  writing: 'Writing the PDF',

  notSupported: (name: string) => `${name} is not a PDF, JPG, PNG or WebP file.`,
  notSupportedDetail: 'Remove it from the list, or convert it to one of those formats first.',
  pdfUnreadable: (name: string) => `${name} could not be read as a PDF.`,
  pdfUnreadableDetail: 'It may be damaged. Remove it from the list and try again.',
  imageUnreadable: (name: string) => `${name} could not be read as an image.`,
  imageDamagedDetail: 'It may be damaged or cut short. Remove it from the list and try again.',
  imageTooLarge: (name: string, megapixels: number) =>
    `${name} has more than ${megapixels} million pixels.`,
  imageTooLargeDetail: 'Make the image smaller first, then add it again.',
  tooManyPages: (pages: number, limit: number) =>
    `The result would have ${pages.toLocaleString('en')} pages; this tool makes PDFs of up to ${limit.toLocaleString('en')}.`,
  tooManyPagesDetail: 'Combine fewer files at once.',
  nothingToCombine: 'Add at least one PDF or image.',

  suffix: 'combined',
});
