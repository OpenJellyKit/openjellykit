import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'png-to-jpg',
  category: 'image',
  title: 'PNG to JPG Converter',
  description:
    'Convert PNG images to JPEG, filling transparent areas with a colour you choose, one or many at once.',
  intro:
    'Screenshots and exported graphics often arrive as large PNG files when a smaller JPEG would do, or a site only accepts JPEG. This page converts them in bulk, with a quality slider to trade size against detail.\n\nJPEG has no transparency. Instead of turning see-through areas black, the tool fills them with a background colour you pick, white to begin with.',
  keywords: [
    'png to jpeg',
    'remove transparency',
    'flatten png',
    'convert png',
    'png converter',
    'jpeg',
  ],
  faq: [
    {
      q: 'What happens to the transparent parts of my PNG?',
      a: 'They are filled with the background colour shown under the format choice. Semi-transparent edges are blended with that colour, so logos keep smooth outlines.',
    },
    {
      q: 'Is JPEG a good choice for screenshots with text?',
      a: 'Text and sharp lines can show faint smudges in JPEG. Keep the quality high (90 or more), or stay with PNG if the result must be crisp.',
    },
  ],
  accepts: {
    kinds: ['image/png'],
    action: 'Convert to JPG',
    intent: 'convert',
    relevance: 70,
    bestFor: ['image/png'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg'] },
  preset: { of: 'image/image-converter', values: { format: 'jpeg', quality: 90 } },
});
