import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pixel-art-editor',
  category: 'design',
  title: 'Pixel Art Editor',
  description:
    'Draw pixel art on a grid up to 128 × 128 with layers, mirroring, fill and palettes, then save it as PNG or GIF.',
  intro:
    'Draw sprites, icons and tiles one pixel at a time with a pencil, eraser, flood fill, color picker, straight lines and rectangles. Mirror strokes left–right, top–bottom or both for symmetrical characters, and keep parts on up to eight layers you can hide, reorder and merge.\n\nOpen a small PNG or GIF to touch it up, or start from a blank canvas or the sample. Save at up to 64 times the size with sharp, unblurred pixels: PNG keeps every color and the transparency, and GIF keeps them exactly too as long as the drawing has no more than 255 colors.',
  keywords: [
    'sprite editor',
    '8-bit art',
    'pixel drawing',
    'icon maker',
    'retro game art',
    'tile editor',
    'favicon drawing',
    'pixel grid',
    'symmetry drawing',
  ],
  related: [
    'design/palette-generator',
    'design/color-converter',
    'image/image-resizer',
    'design/svg-to-png',
  ],
  howItWorks: [
    'The drawing is a grid of cells on each layer, either one solid color or empty. What you see, and what is saved, is the topmost drawn cell of the visible layers.',
    'Lines use Bresenham’s algorithm, so a diagonal steps one cell at a time with no gaps. Fill spreads through cells of the same color that touch side by side.',
    'Saving scales each cell to a solid square with no smoothing, so the edges stay crisp. Exports are capped at 4096 pixels a side so they open on phones too.',
    'GIF files are written with the exact colors of the drawing, plus one see-through entry for empty cells, rather than an approximate palette.',
    'Opening an image keeps pixels that are at least half opaque as solid colors and leaves the rest empty. Only the first frame of an animated GIF is read.',
  ],
  faq: [
    {
      q: 'Is my drawing saved if I close the page?',
      a: 'No. The drawing lives only in this tab and is gone when you close or reload it. Download a PNG to keep your work; you can open it here again later to carry on.',
    },
    {
      q: 'How large can a drawing be?',
      a: 'Up to 128 by 128 pixels, with up to eight layers and the last 60 changes kept for undo. Images to open must also be at most 128 pixels on each side and 5 MB.',
    },
    {
      q: 'Why does my GIF download fail?',
      a: 'A GIF can hold 256 colors, and one is used for transparency. A drawing with more distinct colors cannot be saved as GIF without changing them, so save it as PNG instead.',
    },
    {
      q: 'Can I draw with the keyboard?',
      a: 'Yes. Focus the canvas, move the cursor with the arrow keys and press Space or Enter to use the tool. Line and Rectangle take one press at each end. Ctrl or Cmd with Z undoes.',
    },
  ],
  accepts: {
    kinds: ['image/png', 'image/gif'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Edit as pixel art',
    intent: 'edit',
    relevance: 10,
    boostWhen: ['small'],
  },
  produces: { kinds: ['image/png', 'image/gif'] },
  limits: { maxInputBytes: 5 * 1024 * 1024 },
});
