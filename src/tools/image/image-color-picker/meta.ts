import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-color-picker',
  category: 'image',
  title: 'Image Color Picker with Magnifier',
  description:
    'Click any point of a photo or screenshot to read its exact colour as HEX, RGB and HSL, with a magnifier for precise picking.',
  intro:
    'Need the exact colour of a logo, a button in a screenshot or the sky in a photo? Open the image, then click, tap or drag over it. The colour under the pointer appears as a swatch with its HEX, RGB and HSL codes, ready to copy into CSS or a design tool.\n\nA magnifier shows the 11 × 11 pixels around your pick, so you can see whether you landed on the edge of a shape or on a stray pixel. For photos and compressed images, sample a 3 × 3 or 5 × 5 average instead of a single pixel to even out noise. You can also focus the picture and move pixel by pixel with the arrow keys. The image never leaves your device.',
  keywords: [
    'colour picker',
    'eyedropper',
    'pick colour from image',
    'hex code from image',
    'rgb from picture',
    'hsl',
    'colour from screenshot',
    'pixel colour',
    'colour finder',
  ],
  related: [
    'image/dominant-color-extractor',
    'image/palette-from-image',
    'design/color-converter',
    'image/image-dimensions',
    'image/image-viewer',
  ],
  howItWorks: [
    'The image is decoded in your browser, turned upright if its EXIF data says so, and its pixels are kept in memory for this tab only.',
    'Where you click or tap is converted from the on-screen size to the image’s own pixels, so picks are exact even when a large picture is shown smaller.',
    'An average sample weighs each pixel by its opacity, so fully transparent pixels do not shift the colour. See-through colours are given with their opacity, as eight-digit HEX, rgba() and hsla().',
  ],
  faq: [
    {
      q: 'Why does the colour differ slightly from what the designer specified?',
      a: 'JPEG compression and resizing change pixel values a little, and screenshots can carry a display colour profile. Pick from a flat area away from edges, or use a 3 × 3 or 5 × 5 average, to get closest to the intended colour.',
    },
    {
      q: 'Can I pick colours without a mouse?',
      a: 'Yes. Tap or drag on a touch screen, or focus the picture with Tab and use the arrow keys to move one pixel at a time, holding Shift to move ten.',
    },
    {
      q: 'Which images can I open?',
      a: 'JPEG, PNG, WebP, GIF, AVIF and HEIC in every browser, plus TIFF in Safari, up to 100 MB and 40 megapixels (about 16.7 on iPhones). For an animation, the first frame is used.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Pick a colour',
    intent: 'inspect',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  limits: { maxInputBytes: 100 * 1024 * 1024 },
});
