import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'placeholder-image-generator',
  category: 'image',
  title: 'Placeholder Image Generator',
  description:
    'Make filler images at any width and height up to 4096 pixels, with your colors and label, as PNG, JPEG, WebP or SVG.',
  intro:
    'Mock-ups, wireframes and templates need images of exactly the right size before the real ones exist. Set the width and height, pick a background and text color, and the image shows its own size, such as 1200 × 630, or any label you type. The text is sized to fit and centred.\n\nDownload it as PNG, JPEG or WebP, or as an SVG that stays sharp at any size and weighs a few hundred bytes. The SVG markup is shown too, so you can paste it straight into a page. Everything is drawn in your browser; nothing is fetched from a placeholder service.',
  keywords: [
    'dummy image',
    'filler image',
    'mockup image',
    'wireframe',
    'image of size',
    'blank image',
    'svg placeholder',
    'test image',
    'banner size',
  ],
  related: [
    'image/image-resizer',
    'image/favicon-generator',
    'image/image-converter',
    'design/css-gradient-generator',
    'image/sprite-sheet-generator',
  ],
  howItWorks: [
    'The image is drawn on a canvas at exactly the width and height you set, filled with the background color.',
    'The label, or the size when you leave it empty, is sized to fill most of the width without being taller than about a third of the image, then measured and shrunk if it would still overflow.',
    'PNG, JPEG and WebP downloads are encoded by your browser. The SVG is written as text with the same colors and label, with the label escaped so any characters are safe.',
  ],
  faq: [
    {
      q: 'What is the largest image I can make?',
      a: '4096 × 4096 pixels. That is the largest canvas an iPhone or iPad can draw, so the same limit holds everywhere and a link to your settings works on every device.',
    },
    {
      q: 'Why does the SVG look slightly different from the PNG?',
      a: 'Both use your system’s sans-serif font, but the SVG is drawn by whatever opens it, which may choose a different face and so a slightly different text width. Shapes and colors are identical.',
    },
    {
      q: 'Can I save as WebP in Safari?',
      a: 'No. Safari cannot write WebP from a canvas, so the tool tells you when you ask for it there. PNG, JPEG and SVG work in every browser.',
    },
  ],
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'] },
});
