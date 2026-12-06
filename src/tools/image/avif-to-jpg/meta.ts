import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'avif-to-jpg',
  category: 'image',
  title: 'AVIF to JPG Converter',
  description:
    'Turn AVIF pictures into JPEG files that open in any app, with a quality slider, one or many at a time.',
  intro:
    'AVIF files are small and sharp, but plenty of photo editors, upload forms and older phones still refuse them. This page decodes each AVIF in your browser and saves it as an ordinary JPEG, ready to attach, print or edit.\n\nPick a quality between 1 and 100 (85 is a good balance) and a background colour for any transparent areas, since JPEG cannot store transparency. Add as many files as you like and download them together as a zip.',
  keywords: ['avif converter', 'open avif', 'avif to jpeg', 'convert avif', 'avif photo', 'jpeg'],
  faq: [
    {
      q: 'My browser says it cannot open the AVIF file. Why?',
      a: 'Reading AVIF needs a current browser: Chrome or Edge 85 and later, Firefox 93 and later, or Safari 16.4 and later. Update the browser, or open this page in one of those.',
    },
    {
      q: 'What happens to a transparent AVIF?',
      a: 'JPEG has no transparency, so transparent pixels are filled with the background colour, white unless you choose another.',
    },
    {
      q: 'Are animated AVIF files supported?',
      a: 'Only their first frame is saved. Such files are marked as animated in the list before you convert.',
    },
  ],
  accepts: {
    kinds: ['image/avif'],
    action: 'Convert to JPG',
    intent: 'convert',
    relevance: 70,
    bestFor: ['image/avif'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg'] },
  preset: { of: 'image/image-converter', values: { format: 'jpeg' } },
});
