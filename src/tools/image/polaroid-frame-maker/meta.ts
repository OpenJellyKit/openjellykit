import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'polaroid-frame-maker',
  category: 'image',
  title: 'Instant Photo Frame Maker',
  description:
    'Put a photo in an instant-film style white frame with a wide bottom edge, an optional caption, a slight tilt and a soft shadow.',
  intro:
    'Give a photo the look of an instant print: a square crop in a white card with a narrow border on three sides and a wide strip at the bottom. Write a caption in that strip, in a handwritten look or plain letters, change the frame color, tilt the card a few degrees and let it cast a soft shadow, with a live preview.\n\nThe caption uses fonts already on your device, so how the handwritten look appears depends on what your device has. Save one photo at a time as PNG, JPEG or WebP.',
  keywords: [
    'instant film',
    'instant print',
    'retro photo frame',
    'white border',
    'photo caption',
    'handwritten caption',
    'scrapbook',
    'square photo',
    'photo card',
    'vintage frame',
  ],
  related: [
    'image/image-border-frame',
    'image/add-caption-to-image',
    'image/add-text-to-image',
    'image/rounded-corners',
    'image/image-overlay',
    'image/add-background-to-image',
  ],
  howItWorks: [
    'Your photo is decoded by your browser, upright as the camera recorded it; nothing is uploaded.',
    'Square takes the largest centred square from the photo; Keep its shape uses all of it. The border is 6% of the photo’s shorter side at the top and sides and 30% at the bottom, which gives a square photo the card shape of classic instant prints.',
    'The caption is wrapped and sized to the bottom strip: as large as fits, never more than about half its height.',
    'The card is turned by the tilt, the shadow falls below it, and the result is encoded as PNG, JPEG or WebP.',
  ],
  faq: [
    {
      q: 'Which font does the handwritten caption use?',
      a: 'A script-style font already installed on your device, picked from a list of common ones. Devices differ, so the letters may look different on another computer or phone. Plain uses your device’s ordinary sans-serif font. No font is downloaded.',
    },
    {
      q: 'Can I frame several photos at once?',
      a: 'One at a time: choose a photo, save it, then remove it and choose the next. Your settings stay as they are between photos.',
    },
    {
      q: 'Why is the area around a tilted frame checkered?',
      a: 'That is transparency. Saved as PNG or WebP the card floats on whatever you place it on. Choose a background color under Around the frame if you want JPEG, which has no transparency.',
    },
    {
      q: 'How large a photo can I use?',
      a: 'Files up to 100 MB. On an iPhone or iPad a canvas holds about 16.7 megapixels, on a computer about 100; a larger result is scaled down to fit and the tool says so. The orientation recorded by a phone camera is respected.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Make an instant photo',
    intent: 'edit',
    relevance: 25,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
