import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'add-background-to-image',
  category: 'image',
  title: 'Add Background to Transparent Image',
  description:
    'Fill the transparent areas of a PNG or cut-out with a solid color, a two-color gradient or a photo, with padding and soft edges.',
  intro:
    'A cut-out from a background remover is only half finished until it sits on something. Choose a picture with transparency and put a plain color, a two-color gradient or a photo of your own behind it, with a live preview. Add padding around the subject, and soften a hard or jagged outline with edge feathering so it blends into the new background.\n\nIf the picture you choose has no transparent pixels at all, the tool says so instead of handing back the same picture. Save the result as PNG, JPEG or WebP.',
  keywords: [
    'png background',
    'fill transparent',
    'replace background',
    'background color',
    'white background',
    'gradient background',
    'product photo',
    'cutout',
    'feather edges',
    'transparent png',
  ],
  related: [
    'image/remove-white-background',
    'image/remove-solid-background',
    'image/chroma-key-remover',
    'image/image-overlay',
    'image/image-border-frame',
    'image/polaroid-frame-maker',
  ],
  howItWorks: [
    'Your picture is decoded by your browser, upright as the camera recorded it, and drawn on a canvas; nothing is uploaded.',
    'The background is painted first: a solid color, a gradient between two colors in the direction you pick, or a photo scaled to cover the canvas or fit inside it.',
    'Feathering blurs a copy of the picture’s transparency and keeps the lower of the two values at each pixel, so the outline fades inwards over a narrow band that grows with the picture and never spreads a halo outwards.',
    'The picture is drawn on top and the result is encoded as PNG, JPEG or WebP. Every pixel of the result is opaque, so JPEG loses nothing to transparency.',
  ],
  faq: [
    {
      q: 'What does edge feathering do?',
      a: 'It softens the outline of the cut-out. The pixels on the edge drop to about half their opacity, and Light, Medium and Strong bring them back to full opacity over a band about 0.4%, 1% and 2.4% of the picture’s shorter side wide (at least a pixel or two). Use it when a background remover left a hard, stair-stepped edge; leave it off for clean graphics such as logos.',
    },
    {
      q: 'Why does it say my picture has no transparent pixels?',
      a: 'Because the background can only show where the picture is see-through. A JPEG, or a PNG saved without transparency, is opaque everywhere, so only the padding would change. Remove the background first, then come back.',
    },
    {
      q: 'Which pictures can I use?',
      a: 'PNG, WebP, AVIF or GIF up to 100 MB for the picture (only a GIF’s first frame is used), and any photo your browser opens for the background. The orientation recorded by a phone camera is respected.',
    },
    {
      q: 'Will a large phone photo work on an iPhone?',
      a: 'Yes. An iPhone can only draw about 16.7 megapixels on one canvas, so a larger result is scaled down to fit and the tool says so, with the size it used. On a computer the limit is about 100 megapixels.',
    },
    {
      q: 'Why does WebP fail to save in Safari?',
      a: 'Safari cannot write WebP images from a canvas. The tool tells you when that happens; choose PNG or JPEG instead.',
    },
  ],
  accepts: {
    kinds: ['image/png', 'image/webp', 'image/avif', 'image/gif'],
    maxFiles: 1,
    action: 'Add a background',
    intent: 'edit',
    relevance: 45,
    boostWhen: ['transparent'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
