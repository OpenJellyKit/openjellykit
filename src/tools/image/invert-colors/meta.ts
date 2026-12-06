import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'invert-colors',
  category: 'image',
  title: 'Invert Image Colors',
  description:
    'Turn a picture into its negative by flipping every pixel to its opposite colour, with transparency kept or inverted too.',
  intro:
    'Make a negative of a photo, turn a dark screenshot light, or flip a logo for a dark background. Every red, green and blue value becomes 255 minus itself, so black turns white, blue turns yellow and a scanned black-and-white negative turns back into a positive.\n\nTransparent areas stay transparent unless you choose to invert transparency as well. Drop in one image or many; each one keeps its format where your browser can write it, otherwise it comes back as PNG.',
  keywords: [
    'negative',
    'invert picture',
    'reverse colours',
    'photo negative',
    'film negative',
    'complementary colours',
    'dark mode image',
    'flip colors',
  ],
  related: [
    'image/hue-shift',
    'image/solarize-image',
    'image/grayscale-image',
    'image/threshold-image',
    'image/image-effects',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the image the right way up, including the rotation a phone camera records.',
    "In a background worker every pixel's red, green and blue values are replaced by 255 minus themselves. Alpha is copied unchanged unless you turn on inverting transparency.",
    'The result is saved in the original format where the browser can write it (JPEG and WebP at quality 92), otherwise as PNG.',
  ],
  faq: [
    {
      q: 'Does inverting twice give me the original back?',
      a: 'The inversion itself is exact, so with a PNG you get the very same pixels back. A JPEG is compressed again each time it is saved, so tiny differences can creep in; convert to PNG first if that matters.',
    },
    {
      q: 'Can it turn a scanned film negative into a photo?',
      a: 'It makes a straight RGB inversion, which works well for black-and-white negatives. Colour negatives also have an orange base, so the result will look blue-tinted and need colour correction afterwards.',
    },
    {
      q: 'What does inverting transparency do?',
      a: 'Opaque areas become fully transparent and transparent areas become opaque. It is useful for turning a mask or cut-out inside out. Leave it off to keep the shape of the picture as it is.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 200 MB and up to 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. Larger pictures are refused with a message before any work starts.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Invert colors',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
