import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'levels-curves-editor',
  category: 'image',
  title: 'Levels and Curves Editor',
  description:
    'Adjust the tones of a photo with Levels and a tone curve, for all channels or red, green and blue separately, with a live preview.',
  intro:
    'Levels and curves are the classic tools for fixing exposure and contrast by hand. Levels sets which input tones become pure black and pure white and moves the midtones; the curve then bends the tones in between, for a gentle S of extra contrast or a faded, matte look.\n\nWork on RGB to change brightness and contrast, or on red, green or blue alone to warm, cool or neutralise a colour cast. The preview updates as you move each slider, and a graph shows the resulting curve. Save the result as PNG, JPG or WebP; your settings stay in the page address, so the same adjustment can be reapplied to another photo.',
  keywords: [
    'tone curve',
    'contrast',
    'exposure correction',
    'black point',
    'white point',
    'gamma',
    'brighten photo',
    'colour grading',
    's curve',
    'fix dark photo',
  ],
  related: [
    'image/image-histogram',
    'image/auto-white-balance',
    'image/gamma-correction',
    'image/image-effects',
    'image/hue-shift',
    'image/posterize-image',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Levels maps the input black point to the output black, the input white point to the output white, and stretches the tones between them with the midtone gamma.',
    'The curve passes through five points: black, white, and the outputs you choose for inputs 64, 128 and 192. A smooth monotone cubic joins them, so the curve never overshoots between two points.',
    'Each colour channel’s own Levels and curve are applied first, then the RGB ones on top. Together they become one lookup table per channel.',
    'The tables are applied to every pixel in a background worker while the last result stays on screen. Transparency is kept.',
  ],
  faq: [
    {
      q: 'Can I drag points on the curve?',
      a: 'Not yet. The curve has three movable points at the shadows, midtones and highlights, each set with a slider, which is enough for S-curves, fades and per-channel colour shifts. The graph under the preview shows the exact curve.',
    },
    {
      q: 'How do I fix a flat, hazy photo?',
      a: 'Open the histogram tool to see where the tones start and end, then move Input black up to where the darkest tones begin and Input white down to where the brightest end. The tones are stretched to fill the full range.',
    },
    {
      q: 'Does editing lose quality?',
      a: 'Every adjustment is combined into a single lookup per channel and applied once to the original pixels, so moving sliders back and forth never accumulates damage. Stretching a narrow range can still show banding in smooth skies, as with any 8-bit edit.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 100 MB and pictures up to 40 megapixels, or about 16.7 megapixels on browsers with a smaller canvas such as Safari on iPhone. A larger picture shows a message instead of a preview.',
    },
    {
      q: 'Is my photo uploaded?',
      a: 'No. It is decoded, adjusted and saved by your browser on your own device. The page address keeps only your slider settings, never the photo.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Adjust levels and curves',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
