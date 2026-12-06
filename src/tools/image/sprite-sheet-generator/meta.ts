import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sprite-sheet-generator',
  category: 'image',
  title: 'Sprite Sheet Generator',
  description:
    'Pack icons or animation frames into one PNG sprite sheet, with matching CSS classes and a JSON frame map.',
  intro:
    'Combine many small images into a single sheet so a page or a game loads one file instead of dozens. Drop in icons or animation frames and choose how to arrange them: packed tightly with the MaxRects algorithm for the smallest sheet, or in a row, a column or a grid of equal cells that keeps your order for animations.\n\nYou get three files: the PNG sheet, a stylesheet with one class per image (width, height and background position already worked out), and a JSON map of every frame in the hash layout that most game engines and sprite tools read. Padding between images and power-of-two sheet sizes are one click away.',
  keywords: [
    'css sprites',
    'texture atlas',
    'sprite packer',
    'icon sprite',
    'maxrects',
    'animation frames',
    'spritesheet',
    'texture packer',
    'background position',
    'game sprites',
  ],
  related: [
    'image/gif-maker',
    'image/favicon-generator',
    'image/image-resizer',
    'image/placeholder-image-generator',
    'image/image-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each image is opened by your browser at its own size; nothing is scaled. An SVG is drawn at the size it declares.',
    'The layout is worked out in the background. Packed mode tries a range of sheet widths with the MaxRects algorithm (best short side fit, no rotation) and keeps the smallest sheet; row, column and grid keep the order of the list.',
    'The images are drawn onto one canvas at their positions and saved as PNG, so transparency is kept. The CSS and JSON are written from the same positions, so they always match the sheet.',
  ],
  faq: [
    {
      q: 'How large can the sheet be?',
      a: '4096 × 4096 pixels, the largest canvas every browser, including Safari on iPhone and iPad, can draw. If your images need more, the tool says how large the sheet would be so you can use fewer images or less padding. Up to 500 images at once.',
    },
    {
      q: 'How do I use the CSS?',
      a: 'Put the PNG next to the stylesheet and give an element both the shared class and the image’s own class, for example class="sprite sprite-home". Class names come from the file names, made lower case and safe for CSS; duplicates get -2, -3 and so on.',
    },
    {
      q: 'Are images rotated or trimmed to save space?',
      a: 'No. Every image keeps its orientation and its transparent edges, so the positions in the CSS and JSON are simply where each original image sits on the sheet.',
    },
    {
      q: 'Which layout should I choose for an animation?',
      a: 'Grid or row. Both keep the order of the list, which you can change by dragging, and a grid puts every frame in an equal cell, which is what many animation players expect.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'image/svg+xml'],
    minFiles: 2,
    action: 'Make a sprite sheet',
    intent: 'create',
    relevance: 30,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/png', 'text/css', 'application/json'] },
  limits: { maxInputBytes: 20 * 1024 * 1024, maxFiles: 500, maxTotalBytes: 300 * 1024 * 1024 },
});
