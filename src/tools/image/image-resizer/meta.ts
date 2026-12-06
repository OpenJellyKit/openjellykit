import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-resizer',
  category: 'image',
  title: 'Image Resizer',
  description:
    'Resize one image or a whole batch to exact pixels, a maximum size, or a percentage, with proportions kept and high-quality resampling.',
  intro:
    'Change the pixel dimensions of photos and graphics, one at a time or by the hundred. Fit images inside a maximum width and height while keeping their proportions, force exact dimensions, or scale everything by a percentage.\n\nResizing happens on your device using the browser’s high-quality resampling, so a folder of holiday photos is done in seconds and never leaves your computer.',
  keywords: [
    'resize image',
    'photo resizer',
    'scale image',
    'change image size',
    'pixels',
    'dimensions',
    'shrink image',
    'batch resize',
    'reduce image size',
    'width height',
    'picture',
    '1080x1080',
    '1920x1080',
    '3000x3000',
    '4x6',
    'instagram square',
    '1080p',
  ],
  related: [
    'image/image-compressor',
    'social/social-image-resizer',
    'image/image-cropper',
    'files/zip-maker',
  ],
  howItWorks: [
    'Each image is decoded by your browser, respecting the rotation stored by phone cameras.',
    'The new size is calculated from your settings. "Fit within" never distorts the picture and, unless you allow it, never enlarges a small one.',
    'The image is redrawn at the new size with high-quality smoothing and saved in the format you chose.',
  ],
  faq: [
    {
      q: 'Does resizing reduce quality?',
      a: 'Making an image smaller discards detail by definition, but the result stays sharp. Making one larger cannot add detail, so enlargements look soft. That is why Fit within does not enlarge unless you turn enlarging on; Exact size and a percentage above 100 always give the size asked.',
    },
    {
      q: 'Which formats can I use?',
      a: 'Anything your browser can display: JPEG, PNG, WebP, GIF, BMP and usually AVIF. Results can be saved as JPEG, PNG or WebP. Animated images are reduced to their first frame.',
    },
    {
      q: 'What happens to transparency?',
      a: 'It is kept for PNG and WebP. JPEG cannot store transparency, so transparent areas become white, or the border colour when an exact size is padded.',
    },
    {
      q: 'Is location data removed from my photos?',
      a: 'Yes. Redrawing the image drops embedded metadata such as GPS position, camera model and timestamps.',
    },
  ],
  accepts: {
    kinds: ['image/*'],
    action: 'Resize',
    intent: 'edit',
    relevance: 88,
    boostWhen: ['large'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
