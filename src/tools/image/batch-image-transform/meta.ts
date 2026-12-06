import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'batch-image-transform',
  category: 'image',
  title: 'Batch Image Transform',
  description:
    'Rotate, mirror, crop to a ratio and pad a whole batch of images in one pass, then download them as a zip.',
  intro:
    'Set up the steps once and apply them to every picture you drop: a quarter or half turn, a mirror, a centred crop to a ratio such as 1:1, 4:5 or 16:9, and a plain border of padding in a colour of your choice or left transparent. The steps run in the order shown, so the crop is taken from the picture as it looks after it has been turned.\n\nEach image is decoded, redrawn and saved by your browser, in the same format where it can write it or as PNG, JPEG or WebP if you choose. Several results come back as one zip; nothing is uploaded.',
  keywords: [
    'bulk rotate',
    'crop many photos',
    'square crop',
    'aspect ratio',
    'add border',
    'padding',
    'frame',
    'mirror',
    'instagram 4:5',
    '16:9',
    'zip',
    'multiple images',
  ],
  related: [
    'image/batch-image-rotate',
    'image/batch-crop-to-ratio',
    'image/image-rotator',
    'image/image-cropper',
    'image/batch-image-resizer',
    'image/rounded-corners',
  ],
  howItWorks: [
    'Each picture is decoded the right way up, applying any rotation a phone camera stored, and only its first frame if it is animated.',
    'The quarter turn is applied first, then the mirror, both about the centre, so “left to right” means left to right as you see the turned picture.',
    'The crop keeps the largest area of the chosen ratio from the middle of the turned picture, at full resolution. Nothing is scaled or stretched.',
    'Padding is added on all four sides of the cropped picture. Transparent pixels in the picture itself stay transparent in PNG and WebP; JPEG, which has no transparency, gets the padding colour or white behind them.',
  ],
  faq: [
    {
      q: 'Can I crop off-centre or pick the area by hand?',
      a: 'Not here: every image in the batch is cropped around its centre. For one picture where the subject is off to one side, use the image cropper.',
    },
    {
      q: 'Is quality lost?',
      a: 'Quarter turns, mirrors and crops move pixels without resampling them, and PNG keeps them exactly. JPEG and WebP are compressed again when saved: “Same as input” uses a high quality of 92, and choosing a format shows a quality slider.',
    },
    {
      q: 'How many images can I do at once?',
      a: 'Up to 300 files of 200 MB each. Very large photos are refused if your browser cannot draw them; Safari on iPhone and iPad stops at about 16.7 megapixels.',
    },
    {
      q: 'What happens to animated GIFs and WebPs?',
      a: 'Only the first frame is kept, and the result is a still image. The file list says so before you start.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    action: 'Apply steps to all',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
