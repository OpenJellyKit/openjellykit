import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/extract-pdf-images', {
  action: 'Extract images',
  dropTitle: 'Drop PDFs here',
  saveAs: 'Save images as',
  quality: 'JPG quality',
  skipSmall: 'Skip images under 16 px',
  skipSmallHelp: 'Leaves out spacer pixels, bullets and tiny decorations.',
  loadingEngine: 'Loading the PDF engine',
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,

  noImages: 'This PDF has no embedded images to extract.',
  noImagesHint:
    'Pages that look like pictures may be drawn as vector shapes or text instead. To save whole pages as pictures, use PDF to Images.',
  noneKept: (found: number) =>
    `Found ${pluralize(found, 'image')}, but none could be saved with the current settings.`,
  noneKeptHint: 'Turn off “Skip images under 16 px” to include small ones.',
  noCanvas: 'This browser could not create a drawing surface for the image.',
  badImageData: 'An image in this PDF could not be decoded.',

  reportTitle: (name: string) => `Images not saved from ${name}`,
  tooLarge: (page: number, width: number, height: number) =>
    `Page ${page}: ${width} × ${height} px is larger than a browser can draw.`,
  tooMany: (limit: number) => `Stopped after ${limit} images; split the PDF to extract the rest.`,
});
