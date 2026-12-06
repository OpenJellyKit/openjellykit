import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'compress-image-to-size',
  category: 'image',
  title: 'Compress Image to a Target Size in KB',
  description:
    'Shrink a photo to fit under an exact size such as 50 KB or 100 KB for an upload form, lowering quality first and then dimensions.',
  intro:
    'Upload forms for visas, job portals and exam registrations often refuse any photo over a fixed size, such as 20 KB, 50 KB or 200 KB. Enter that number and this tool finds the best image that fits: the highest quality under the limit at full size, and, if even the lowest quality you allow is still too big, the same search on a slightly smaller picture until it fits.\n\nYou choose JPEG or WebP, the lowest quality you will accept, and whether the dimensions may shrink. A KB is counted as 1,000 bytes, so the result also passes forms that count 1,024.',
  keywords: [
    'reduce photo to 50kb',
    'image under 100kb',
    'image under 200kb',
    'resize photo to 20kb',
    'shrink jpg file size',
    'photo for upload form',
    'passport photo size kb',
    'make image smaller in kb',
    'target file size',
    '20kb',
    '50kb',
    '100kb',
    '200kb',
    '500kb',
    '1mb',
  ],
  related: [
    'image/image-compressor',
    'image/batch-image-compressor',
    'image/image-resizer',
    'image/web-image-optimizer',
    'image/image-converter',
  ],
  howItWorks: [
    'The image is decoded in your browser and turned upright from its camera orientation; transparency becomes the background colour you choose for JPEG.',
    'It is first encoded at quality 100. If that is over the target, the tool tries your lowest allowed quality, then halves the range between them until it has the highest quality that fits.',
    'If even the lowest allowed quality is too big and shrinking is on, the width and height are reduced in proportion to how far over the target it was, and the quality search runs again.',
    'Every result is at or under the target. The file is named after the original with the target added, such as photo-50kb.jpg.',
  ],
  faq: [
    {
      q: 'Why is my 50 KB result 49 KB and not exactly 50?',
      a: 'An encoder makes files in steps, one per quality level, so the tool picks the largest step that does not go over. It never goes over: being under is what an upload form checks.',
    },
    {
      q: 'Does a KB here mean 1,000 or 1,024 bytes?',
      a: '1,000 bytes. A form that counts 1,024 allows slightly more, so a file made for 50 KB here passes either way.',
    },
    {
      q: 'Will it change the width and height of my photo?',
      a: 'Only when quality alone cannot reach the target, and only if "Shrink the dimensions if needed" is on. The proportions are always kept. Turn it off and the tool tells you the smallest size reached instead.',
    },
    {
      q: 'Why can I not choose PNG?',
      a: 'PNG is lossless and has no quality setting to lower, so it cannot be squeezed to a chosen size. JPEG works for every photo and every form; WebP is smaller still where the form accepts it.',
    },
    {
      q: 'Is my photo uploaded?',
      a: 'No. Decoding, every trial encode and the final file are all made in this browser tab, and nothing is sent over the network.',
    },
    {
      q: 'How large an image can I use?',
      a: 'Files up to 200 MB, and as many pixels as your browser can draw (about 16 megapixels on iPhones). Very large photos take a few seconds, because every try is a full encode.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Compress to a size',
    intent: 'compress',
    relevance: 75,
    boostWhen: ['large'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 100, warnBytes: 50 * 1024 * 1024 },
});
