import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-border-frame',
  category: 'image',
  title: 'Image Border and Frame',
  description:
    'Frame a photo with a colored border, rounded corners, a soft drop shadow and space on a background color of your choice.',
  intro:
    'Give a picture a finished edge for a post, a slide or a print. Set the width and color of the border, round the corners, add space around it on a plain or transparent background, and lift it off the page with a soft drop shadow, all with a live preview.\n\nEvery measurement is a share of the photo’s shorter side, so the same settings look the same on a small screenshot and a large camera photo. The photo itself keeps every pixel at its original size; the frame is added around it. Save as PNG, JPEG or WebP.',
  keywords: [
    'add border',
    'photo frame',
    'picture border',
    'rounded corners',
    'drop shadow',
    'padding',
    'matte',
    'passe partout',
    'white border',
    'polaroid style',
  ],
  related: [
    'image/screenshot-studio',
    'image/add-text-to-image',
    'image/image-resizer',
    'image/image-rotator',
    'image/image-watermark',
    'image/meme-generator',
    'image/image-effects',
  ],
  howItWorks: [
    'Your photo is decoded by your browser and drawn on a canvas made larger by the border and the space around it; nothing is uploaded.',
    'The frame is a rounded rectangle filled with the border color, and it is what casts the shadow, so the shadow follows the rounded corners.',
    'The photo is drawn inside the frame at its own size, with its corners rounded to match once the radius is wider than the border.',
    'The canvas is then encoded as PNG, JPEG or WebP. A transparent background survives only in PNG and WebP; JPEG has no transparency.',
  ],
  faq: [
    {
      q: 'Why are the sizes percentages instead of pixels?',
      a: 'So a setting means the same thing on any photo. 1% is a hundredth of the shorter side: on a 4000 × 3000 photo a 3% border is 90 pixels wide, on a 1200 × 800 one it is 24 pixels.',
    },
    {
      q: 'The shadow looks cut off. Why?',
      a: 'The shadow falls into the space around the frame. If the space is narrower than the shadow’s softness plus its drop, the edge of the canvas clips it. Raise Space around.',
    },
    {
      q: 'Is my photo resized or recompressed?',
      a: 'It is not resized: the frame is added around it, so the result is larger than the original. Saving as PNG keeps every pixel exactly; JPEG and WebP compress the whole result once.',
    },
    {
      q: 'How large a photo can I frame?',
      a: 'Files up to 100 MB. The framed result must fit what your browser can draw: about 100 megapixels on a computer and about 16.7 megapixels on an iPhone or iPad. The tool says so if it is too large.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Add a border',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
