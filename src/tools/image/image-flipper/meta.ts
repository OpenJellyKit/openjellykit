import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-flipper',
  category: 'image',
  title: 'Image Flipper',
  description:
    'Mirror images left to right, top to bottom or both, for a single picture or a whole batch, with JPEG kept as JPEG and PNG as PNG.',
  intro:
    'Fix a selfie that came out back to front, mirror a product shot so it faces the text, or turn a design upside down for a reflection. Pick the direction, drop in one image or dozens, and download them individually or as a zip.\n\nEach file keeps its format where your browser can write it: JPEG stays JPEG and PNG stays PNG. A format the browser cannot save, such as GIF or BMP, or WebP in Safari, comes back as PNG, and the file name shows which.',
  keywords: [
    'mirror image',
    'flip photo',
    'reverse picture',
    'mirror selfie',
    'horizontal flip',
    'vertical flip',
    'upside down',
    'reflect',
    'batch mirror',
  ],
  related: [
    'image/image-rotator',
    'image/image-converter',
    'image/image-resizer',
    'image/batch-image-transform',
  ],
  howItWorks: [
    'Each image is decoded by your browser the right way up, applying any rotation stored by a phone camera.',
    'It is drawn onto a canvas mirrored about its centre, which moves pixels without resampling them.',
    'The canvas is saved in the original format when the browser can write it (JPEG and WebP at quality 92), otherwise as PNG.',
  ],
  faq: [
    {
      q: 'What is the difference between flipping and rotating?',
      a: 'Mirroring left to right makes text read backwards; rotating by 180° turns the picture upside down but text still reads correctly once turned back. Mirroring both ways gives the same result as a 180° rotation.',
    },
    {
      q: 'Does flipping a JPEG lose quality?',
      a: 'The flip itself is exact, but saving a JPEG again compresses it once more. At quality 92 the difference is very hard to see. Convert to PNG first if you need no loss at all.',
    },
    {
      q: 'What happens to animated GIFs?',
      a: 'Only the first frame is mirrored, and it is saved as PNG. Animated files are marked in the list before you start.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Flip',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
