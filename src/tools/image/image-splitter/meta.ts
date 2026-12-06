import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-splitter',
  category: 'image',
  title: 'Image Splitter',
  description:
    'Cut one image into a grid of equal tiles, or into 1080 px carousel slides that swipe seamlessly, and download them all as a zip.',
  intro:
    'Make a panorama swipe seamlessly across a carousel, turn one photo into a nine-post profile grid, or cut a large chart into printable pieces. Choose how many rows and columns, and every tile is saved as its own image, numbered row by row from the top left.\n\nTiles are cut exactly along pixel lines with nothing lost or repeated. When the size does not divide evenly, some tiles are one pixel wider or taller than the others. For a three-slide carousel at 1080 × 1350 each, start from an image 3240 × 1350.\n\nOr switch to carousel slides: every slide comes out exactly 1080 × 1350 or 1080 × 1080, from any picture. The number of slides follows the picture’s shape unless you set it, and the picture is either cropped evenly to fill the slides or fitted inside them on a colour.',
  keywords: [
    'grid maker',
    'carousel splitter',
    'cut photo into pieces',
    'tile image',
    'panorama carousel',
    'instagram grid',
    'slice picture',
    'divide image',
    'carousel slides',
    'seamless swipe',
  ],
  related: [
    'image/image-combiner',
    'image/image-cropper',
    'image/image-resizer',
    'social/social-image-resizer',
    'social/instagram-carousel-splitter',
  ],
  howItWorks: [
    'The image is decoded by your browser the right way up, applying any rotation a phone camera stored.',
    'The width and height are divided into the rows and columns you chose, rounding each edge to a whole pixel so tiles differ by at most one pixel.',
    'Each tile is copied onto its own canvas without resizing and saved; Download all puts them in one zip.',
    'For carousel slides the picture is scaled once to cover (or fit) the whole row of slides, and every slide draws that same scaled picture shifted by one slide width, so the edges meet exactly.',
  ],
  faq: [
    {
      q: 'In what order are the tiles numbered?',
      a: 'Row by row from the top left: the first row left to right, then the second. For a carousel with one row, tile 01 is the leftmost slide, so upload them in file order.',
    },
    {
      q: 'Do the tiles lose quality?',
      a: 'They are not resized. PNG tiles are exact copies of the pixels; JPEG and WebP tiles are compressed again at quality 92, which is very hard to tell apart from the original.',
    },
    {
      q: 'What does carousel slides mode do differently?',
      a: 'It makes every slide a fixed size, 1080 × 1350 or 1080 × 1080, by scaling the picture across the row of slides and cropping or bordering the rest. A seam guide, one extra picture with the cuts marked and the cropped part shaded, shows where each slide begins; leave it out when you post.',
    },
    {
      q: 'How many tiles can I make?',
      a: 'Up to 20 rows and 20 columns, 400 tiles in all, as long as every tile is at least one pixel on each side.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Split into tiles',
    intent: 'organize',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/zip'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 40 * 1024 * 1024 },
});
