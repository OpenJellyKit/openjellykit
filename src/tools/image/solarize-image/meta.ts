import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'solarize-image',
  category: 'image',
  title: 'Solarize Image',
  description:
    'Invert the tones above a threshold you choose for the surreal, half-negative look of a solarized darkroom print.',
  intro:
    'Solarization is the darkroom accident Man Ray made famous: part of the print reverses, so highlights turn dark while shadows stay as they were, often with glowing outlines where the two meet. This tool recreates it digitally by inverting every colour value above a threshold.\n\nA threshold of 128 gives the classic look. Lower it to reverse more of the picture, raise it to touch only the brightest highlights. Transparency is kept, and each image keeps its format where your browser can write it.',
  keywords: [
    'sabattier effect',
    'darkroom effect',
    'partial negative',
    'surreal photo',
    'man ray',
    'tone reversal',
    'psychedelic',
    'retro filter',
  ],
  related: [
    'image/invert-colors',
    'image/posterize-image',
    'image/threshold-image',
    'image/hue-shift',
    'image/image-effects',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each red, green and blue value is compared with the threshold on its own.',
    'A value above the threshold becomes 255 minus itself; a value at or below it is kept. With a threshold of 255 nothing changes; with 0 almost everything is inverted.',
    'Transparency is kept, and the result is saved in the original format where your browser can write it.',
  ],
  faq: [
    {
      q: 'Why do colours change, not only brightness?',
      a: 'Each channel is checked separately, so in an orange pixel the strong red may be reversed while the weaker green and blue are not. That shift of colour is part of the solarized look.',
    },
    {
      q: 'What threshold should I start with?',
      a: '128, the middle of the range, gives the classic result where the brightest tones fold back to mid-gray. Try 160 to 200 for a gentler effect on the highlights only.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 200 MB and up to 40 megapixels (about 7,700 × 5,200), or less on browsers whose canvas is smaller, such as Safari on iPhone at about 16.7 megapixels. Larger pictures are refused with a message before any work starts.',
    },
    {
      q: 'Are my images uploaded?',
      a: 'No. The image is decoded, changed and saved by your browser, in a background worker on your own device. Nothing is sent anywhere, and closing the tab discards it.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Solarize',
    intent: 'edit',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
