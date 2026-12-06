import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-rotator',
  category: 'image',
  title: 'Image Rotator',
  description:
    'Rotate a picture by quarter turns or any angle to level a horizon, with mirroring and automatic cropping.',
  intro:
    'Turn a sideways photo upright with one click, or straighten a tilted horizon by tenths of a degree while watching a live preview. Mirroring left to right or top to bottom is one switch away.\n\nA picture turned by an odd angle leaves empty triangles in its corners. Choose Crop to keep the largest upright rectangle that has none, in the photo’s own proportions, or Fill to keep every pixel on a background colour of your choice. Save the result as PNG, JPEG or WebP.',
  keywords: [
    'rotate photo',
    'straighten',
    'level horizon',
    'tilt',
    'turn picture',
    'sideways photo',
    'upside down',
    'mirror',
    'flip',
    'degrees',
    'angle',
    'crop corners',
  ],
  related: [
    'image/image-flipper',
    'image/image-cropper',
    'image/image-resizer',
    'image/image-converter',
    'image/batch-image-rotate',
  ],
  howItWorks: [
    'Your image is decoded by the browser the right way up, applying the rotation a phone camera stored.',
    'The quarter turn and the fine angle are added together. Mirroring is applied first, then the rotation, about the centre of the picture.',
    'With Crop, the result is the largest rectangle with the picture’s proportions that fits inside the turned image, so no empty corner remains. With Fill, the canvas grows to hold the whole turned picture.',
  ],
  faq: [
    {
      q: 'Does a 90° turn lose quality?',
      a: 'The pixels are moved, not resampled, so the picture itself is unchanged. Saving as JPEG or WebP re-compresses it once; choose PNG to avoid that.',
    },
    {
      q: 'How much does straightening crop away?',
      a: 'It depends on the angle and the shape: a 3° correction of a 4:3 photo keeps about 94% of the width and height. Use Fill instead if you want to keep everything.',
    },
    {
      q: 'Can I rotate many images at once?',
      a: 'This page works on one image with a live preview. To mirror a whole batch, use the image flipper.',
    },
    {
      q: 'Why is the iPhone version limited to smaller results?',
      a: 'Safari on iPhone and iPad cannot draw a canvas larger than about 16.7 megapixels. The tool checks what your browser can draw and says so instead of saving a blank image.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Rotate',
    intent: 'edit',
    relevance: 60,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
