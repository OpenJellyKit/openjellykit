import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'batch-image-compressor',
  category: 'image',
  title: 'Batch Image Compressor',
  description:
    'Compress many images in one run, at a fixed quality or under a file size you set, and download them as a ZIP.',
  intro:
    'Add a whole set of pictures and choose how to compress them: at one quality for all, or under a largest file size, such as 200 KB for an upload form that refuses anything bigger. With a size target, each image gets the highest quality that still fits, found by trying a handful of qualities in turn.\n\nThe list shows every file\'s size before and after and the percentage saved, and "Download all" puts the results in one ZIP. Images are handled one at a time in this tab, so a long batch stays within a phone\'s memory.',
  keywords: [
    'compress multiple images',
    'bulk image compression',
    'reduce photo size',
    'compress to 200kb',
    'image under 100kb',
    'shrink many photos',
    'jpeg quality',
    'target file size',
  ],
  related: [
    'image/image-compressor',
    'image/web-image-optimizer',
    'image/batch-image-resizer',
    'image/batch-image-converter',
    'files/zip-maker',
  ],
  howItWorks: [
    'Each image is decoded in your browser, turned upright from its camera orientation, and scaled down if you set a longest side.',
    'With a quality aim it is encoded once at that quality. With a size aim it is encoded at quality 100, then at 1, then by halving the range between them until the best quality under your target is found, in at most nine tries.',
    'The new file is named after the original with "-min" added, so it never replaces the original when downloaded next to it.',
  ],
  faq: [
    {
      q: 'What happens if an image cannot get under my target size?',
      a: 'If even the lowest quality is too big, that file is marked as failed with its smallest possible size, and the others carry on. Set a longest side, such as 1600 px, so the picture has fewer pixels to store, and run it again.',
    },
    {
      q: 'Why can a size target not be used with PNG?',
      a: 'PNG is lossless: it has no quality setting to lower, so there is nothing to trade for size. Pick JPEG or WebP for a size target, or reduce the longest side of PNG images instead.',
    },
    {
      q: 'Are the images uploaded anywhere?',
      a: 'No. Decoding, compressing and zipping all happen in this browser tab, and nothing is sent over the network.',
    },
    {
      q: 'How many images can I add?',
      a: 'Up to 300 files of up to 200 MB each. Very large photos take a few seconds each with a size target, because each try is a full encode.',
    },
    {
      q: 'Does compression keep animation or metadata?',
      a: 'No. Only the first frame of an animated image is kept, and the list says so when you add it. Camera details and location are not copied into the new file.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Compress all',
    intent: 'compress',
    relevance: 60,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/webp', 'image/png'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
