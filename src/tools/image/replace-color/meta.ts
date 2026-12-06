import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'replace-color',
  category: 'image',
  title: 'Replace a Color in an Image',
  description:
    'Swap one color in a picture for another, with a tolerance and a soft edge, keeping the light and shadow of the original.',
  intro:
    'Pick the color to change and the color you want instead, and every pixel close enough to it is swapped across the whole picture: a red car turned blue, a logo recolored to a new brand color, a green wall made grey.\n\n"Keep shading" moves each matched pixel by the same step, so highlights and shadows stay where they were. "Hue only" turns the hue and leaves saturation and brightness alone, which suits photos of fabric and painted surfaces. "Solid color" paints a flat color, for icons and flat graphics. Tolerance decides how different a pixel may be and still count; the soft edge blends the pixels just past it.',
  keywords: [
    'change color',
    'recolor',
    'swap colour',
    'color changer',
    'change hue of object',
    'replace colour',
    'recolour logo',
    'color swap',
  ],
  related: [
    'image/hue-shift',
    'image/colorize-image',
    'image/remove-solid-background',
    'image/palette-from-image',
    'image/duotone-effect',
    'image/image-filters',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The image is decoded in your browser, turned upright from its camera orientation, and handed to a background worker so the page stays responsive.',
    'Each pixel is compared with the color to replace: by its distance in red, green and blue, or, in Hue only, by the angle between hues. Greys have no hue, so Hue only never touches them.',
    'Within the tolerance a pixel is replaced in full; across the soft edge it is blended, less and less, with its original color. Transparency is never changed.',
    'The result is saved in the same format as the original where your browser can write it, and as PNG otherwise.',
  ],
  faq: [
    {
      q: 'How do I find the exact code of the color in my picture?',
      a: 'Read it with any image editor or viewer that shows the color under the pointer, and type it into "Color to replace" as #rrggbb. It need not be exact: raise the tolerance until the whole area is caught.',
    },
    {
      q: 'Why did nothing change?',
      a: 'No pixel was within the tolerance of the color you chose, and the tool says so instead of giving back the same picture. Raise the tolerance, or pick the color more precisely.',
    },
    {
      q: 'Which mode should I use?',
      a: "Keep shading for most photos. Hue only when the object has strong highlights or deep shadows, since it keeps each pixel's own brightness. Solid color for logos, icons and flat artwork where shading does not matter.",
    },
    {
      q: 'Can I change only one area of the image?',
      a: 'No: every matching pixel in the picture changes. If the same color appears elsewhere, lower the tolerance or crop the image first.',
    },
    {
      q: 'Is my image uploaded?',
      a: 'No. The image is decoded, recolored and encoded in this browser tab, and nothing is sent over the network.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Replace a color',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
