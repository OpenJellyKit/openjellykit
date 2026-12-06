import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'hue-shift',
  category: 'image',
  title: 'Hue Shift',
  description:
    'Rotate the colours of an image around the colour wheel by any angle, keeping its brightness and saturation.',
  intro:
    "Turn a red jacket green, a blue sky purple, or try a whole range of colourways for a graphic. Every pixel's hue is turned by the angle you choose, from −180° to 180°; its saturation and lightness stay as they were, so the picture keeps its shading and grays stay gray.\n\nA shift of 120° turns the primaries round, red to green, green to blue and blue to red; −120° turns them the other way. Process one image or a whole batch; each keeps its format where your browser can write it.",
  keywords: [
    'change colour',
    'recolor',
    'rotate hue',
    'colour wheel',
    'hue rotate',
    'colourway',
    'swap colors',
    'tint shift',
  ],
  related: [
    'image/invert-colors',
    'image/colorize-image',
    'image/sepia-filter',
    'image/duotone-effect',
    'image/image-effects',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each pixel is converted from RGB to hue, saturation and lightness (HSL).',
    'The hue is turned by your angle and wrapped round the circle; saturation and lightness are left exactly as they were, then the colour is converted back to RGB.',
    'Grays, black and white have no hue and come out unchanged. Transparency is kept.',
  ],
  faq: [
    {
      q: 'Why do some colours look brighter after the shift?',
      a: 'The shift keeps HSL lightness, not perceived brightness. Pure yellow and pure blue have the same HSL lightness but the eye sees yellow as much brighter, so turning blue to yellow makes that area look lighter.',
    },
    {
      q: 'Can I change only one colour?',
      a: 'No. This tool turns every colour by the same angle. To recolour a single object you need a selection, which this tool does not have.',
    },
    {
      q: 'Is 180° the same as inverting?',
      a: 'No. A 180° turn gives each colour its complementary hue but keeps its lightness, so a dark red becomes a dark cyan. Inverting also flips light and dark.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 200 MB and up to 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. Larger pictures are refused with a message before any work starts.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Shift hue',
    intent: 'edit',
    relevance: 20,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
