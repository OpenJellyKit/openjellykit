import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'batch-image-rotate',
  category: 'image',
  title: 'Batch Image Rotate',
  description:
    'Turn or mirror a whole set of images by the same amount, each first set upright from its camera tag, and download them together as a ZIP.',
  intro:
    'Fix a batch of scans or photos that all came out sideways in one go. Choose a quarter turn right or left, or a half turn, add a left-to-right or top-to-bottom mirror if you need one, and every picture gets exactly the same treatment.\n\nPhotos are first put upright from their camera orientation tag, so the turn you choose applies to the picture as you see it. JPEG, PNG and WebP keep their format by default; formats the browser cannot write, such as GIF or HEIC, come out as PNG.',
  keywords: [
    'rotate multiple images',
    'bulk rotate photos',
    'turn pictures sideways',
    'rotate 90 degrees',
    'mirror images',
    'flip photos',
    'fix sideways scans',
  ],
  related: [
    'image/image-rotator',
    'image/image-flipper',
    'image/batch-image-resizer',
    'image/batch-crop-to-ratio',
  ],
  howItWorks: [
    'Each image is decoded in your browser and turned upright according to its orientation tag, the way your photo viewer shows it.',
    'The chosen mirror is applied to the picture first, then the turn, by redrawing it on a canvas. Quarter turns are exact: no pixel is blurred or lost.',
    'The result is saved in the original format where the browser can write it, otherwise as PNG, and named with "-rotated" added.',
  ],
  faq: [
    {
      q: 'Does rotating a JPEG lose quality?',
      a: 'A JPEG is decoded and encoded again, which costs a little detail. The default quality of 92 keeps that loss very hard to see. Choose PNG if you need a lossless copy, at the cost of a much larger file.',
    },
    {
      q: 'Can I straighten a slightly tilted photo?',
      a: 'Not in a batch: this tool does quarter and half turns only, which suit every picture alike. The single-image rotator has a straighten slider for small angles.',
    },
    {
      q: 'Some photos came out turned the wrong way. Why?',
      a: 'Phones often store pictures sideways with a tag saying how to show them. This tool follows that tag first, so a photo that already looked right gets turned from how you saw it. Put photos that need different turns in separate batches.',
    },
    {
      q: 'How many images can I rotate at once?',
      a: 'Up to 300 files of up to 200 MB each. They are processed one after another, and none of them leaves your device.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Rotate all',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
