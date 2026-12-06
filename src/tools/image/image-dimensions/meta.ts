import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-dimensions',
  category: 'image',
  title: 'Image Dimensions Checker',
  description:
    'See the width, height, aspect ratio, megapixels, file size and real format of one image or hundreds.',
  intro:
    'Check whether photos meet an upload requirement, find the odd one out in a folder of product shots, or simply learn how big a picture really is. Drop in any number of images and get one table with each file’s pixel size, aspect ratio, megapixels, file size and format, plus a CSV copy to paste into a spreadsheet.\n\nThe format is read from the file’s contents, not its name, so a PNG renamed to .jpg is reported as PNG. Sizes are shown the right way up, with a phone camera’s rotation applied.',
  keywords: [
    'image size',
    'pixel size',
    'resolution',
    'width and height',
    'aspect ratio',
    'megapixels',
    'photo size',
    'how big is my image',
    'file format',
    'batch',
  ],
  related: [
    'image/image-resizer',
    'image/image-metadata-viewer',
    'image/image-converter',
    'calc/aspect-ratio-calculator',
    'calc/dpi-print-size-calculator',
  ],
  howItWorks: [
    'The first bytes of each file are read to identify its real format and, for animated GIF, PNG and WebP files, to spot animation.',
    'The image is then decoded by your browser to get its upright size, the way it appears in a gallery app.',
    'HEIC photos are decoded locally in every browser. If your browser cannot open another format (such as TIFF outside Safari), the size stored in the file header is shown where the format gives one, and marked as such.',
  ],
  faq: [
    {
      q: 'Why does the size differ from what my camera app says?',
      a: 'Phones often save photos sideways and record the rotation separately. This tool applies that rotation, so a portrait photo is reported as taller than it is wide.',
    },
    {
      q: 'How is the aspect ratio written?',
      a: 'As whole numbers when they are small, such as 16:9 or 4:3. Otherwise as a decimal against one, such as 1.78:1, which is easier to compare.',
    },
    {
      q: 'Is anything uploaded or changed?',
      a: 'No. Files are read in your browser and never modified or sent anywhere.',
    },
    {
      q: 'How many images can I check?',
      a: 'Up to 500 files at once, each up to 200 MB.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Show dimensions',
    intent: 'inspect',
    relevance: 30,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 500 },
});
