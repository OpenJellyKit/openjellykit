import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-effects',
  category: 'image',
  title: 'Image Effects',
  description:
    'Apply a photo look, blur, tint, duotone, edge outline, emboss, film grain, vignette, gamma or black and white to a picture, with a live preview.',
  intro:
    'Pick an effect, move its sliders and watch the preview change. Ten effects share one page: five ready-made photo looks with an intensity control, a smooth blur, a single-colour tint, a two-colour duotone, an edge outline, an embossed relief, film grain, a vignette that darkens or lightens the edges, a gamma curve for the mid-tones and a black and white conversion with a choice of channel weights.\n\nThe result is the same size as your picture and can be saved as PNG, JPEG or WebP. Every pixel is computed in your browser, large pictures in a background thread, and nothing is uploaded.',
  keywords: [
    'photo filter',
    'picture filter',
    'apply filter',
    'blur photo',
    'tint',
    'duotone',
    'outline',
    'emboss',
    'grain',
    'gamma',
    'black and white',
    'monochrome',
    'vignette',
  ],
  related: [
    'image/image-filters',
    'image/blur-image',
    'image/grayscale-image',
    'image/duotone-effect',
    'image/vignette-effect',
    'image/image-resizer',
    'image/image-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your picture is decoded by the browser, upright, at its full size, and its pixels are read from a canvas.',
    'The chosen effect is computed pixel by pixel on that data. Pictures over one megapixel are handed to a background worker so the page stays responsive; moving a slider again stops the old run.',
    'Blur is three box blurs in a row, a close approximation of a Gaussian that takes the same time at any radius. Edges and emboss use the Sobel gradient of brightness.',
    'The result is drawn back to the canvas and saved in the format you click. Transparency is kept in PNG and WebP.',
  ],
  faq: [
    {
      q: 'Is the full-resolution image processed, or only the preview?',
      a: 'The full resolution. The preview is the result itself, scaled to fit the screen, and the download is exactly what you see.',
    },
    {
      q: 'How large a picture can it handle?',
      a: 'Files up to 100 MB and pictures up to 40 megapixels. Safari on iPhone and iPad draws at most about 16.7 megapixels, and the tool says so instead of saving a blank image.',
    },
    {
      q: 'Why does the preview go blank for a moment on a large photo?',
      a: 'While a large picture is being processed the canvas is cleared, so that a download cannot pick up the untouched original. It refills when the effect is done.',
    },
    {
      q: 'Can I apply two effects in a row?',
      a: 'Save the result, then open the saved file here again and pick the next effect. Each pass re-encodes JPEG and WebP once, so use PNG between steps to avoid adding compression.',
    },
    {
      q: 'Are my photos uploaded?',
      a: 'No. Decoding, the effect and encoding all happen in your browser, and the page makes no network request with your picture.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Apply an effect',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
