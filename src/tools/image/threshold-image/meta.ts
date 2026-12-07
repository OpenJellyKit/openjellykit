import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'threshold-image',
  category: 'image',
  title: 'Black and White Threshold',
  description:
    'Turn an image into pure black and white at a cutoff you set or one found automatically, with optional dithering for shading.',
  intro:
    "Make a crisp two-colour version of a scan, a signature, a logo or a photo for a stencil, a laser engraver or a thermal printer. Every pixel becomes either pure black or pure white depending on its brightness.\n\nSet the cutoff yourself, or let the tool choose one with Otsu's method, which finds the level that best separates dark from light in that picture. Dithering keeps the impression of gray tones with patterns of dots: error diffusion (Floyd–Steinberg) looks like newsprint, ordered (Bayer) gives a regular crosshatch. Save as PNG to keep every pixel exactly black or white.",
  keywords: [
    'bitmap',
    '1-bit',
    'monochrome',
    'binarize',
    'otsu',
    'dithering',
    'floyd steinberg',
    'stencil',
    'two colour',
    'line art',
  ],
  related: [
    'image/grayscale-image',
    'image/posterize-image',
    'image/halftone-effect',
    'image/photo-to-sketch',
    'image/signature-extractor',
    'image/image-effects',
  ],
  howItWorks: [
    "Each pixel's brightness is computed from its colour with the Rec. 601 weights (0.299 red, 0.587 green, 0.114 blue).",
    "With a fixed cutoff, brightness at or above it becomes white and below it black. Automatic mode builds a histogram of the visible pixels and picks the cutoff by Otsu's method.",
    "Error diffusion passes each pixel's rounding error on to its unvisited neighbours; ordered dithering compares against an 8 × 8 Bayer pattern around the cutoff.",
    'Saved as PNG, the edges stay exact and transparency is kept; JPEG and WebP would add gray pixels along them.',
  ],
  faq: [
    {
      q: 'Which dithering should I choose?',
      a: 'None for text, signatures and logos, where you want clean edges. Error diffusion for photos, where it keeps the most detail. Ordered for a deliberate retro pattern or for printers that smear scattered single dots.',
    },
    {
      q: 'What does automatic mode do?',
      a: "It uses Otsu's method: it tries every cutoff and keeps the one that makes the dark group and the light group each as uniform as possible. It works best when the picture has clear dark and light parts, such as ink on paper.",
    },
    {
      q: 'Is the output a true 1-bit file?',
      a: 'Saved as PNG, every pixel is exactly black or white, but the file is a standard PNG with 8 bits per channel, because that is what browsers write. It opens everywhere and compresses well.',
    },
    {
      q: 'Is there a size limit?',
      a: 'One picture at a time, up to 100 MB and 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. A larger picture is refused with a message before any work starts.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Make pure black and white',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'threshold' } },
});
