import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gif-to-jpg',
  category: 'image',
  title: 'GIF to JPG Converter',
  description:
    'Save the first frame of each GIF, animated or still, as a JPG on a background colour you choose, for one file or a whole batch.',
  intro:
    'JPG is what most photo editors, print services and document uploads expect, and a GIF is often turned away. This page saves the first frame of each GIF as a JPG, for one file or a batch, ready to download one by one or together as a zip.\n\nJPG has no transparency, so the see-through parts of a GIF are filled with a background colour you pick, white unless you change it. An animated GIF is marked as animated in the list before you convert, because only its first frame becomes the JPG.',
  keywords: [
    'gif to jpeg',
    'still from gif',
    'gif thumbnail',
    'remove gif transparency',
    'gif background colour',
    'batch gif',
    'convert gif',
  ],
  related: ['media/gif-frame-extractor', 'image/image-converter', 'image/gif-to-png'],
  faq: [
    {
      q: 'What happens to the transparent parts of my GIF?',
      a: 'They are filled with the background colour, white by default. Choose another colour under Background before converting, for example the colour of the page or slide the picture will sit on.',
    },
    {
      q: 'Will the JPG look exactly like the GIF?',
      a: 'Close, but not pixel for pixel: JPG compression softens sharp edges slightly and can leave faint speckles around text and lines. A higher quality setting reduces this; if you need the frame exactly, save it as PNG instead.',
    },
    {
      q: 'Can I choose which frame becomes the JPG?',
      a: 'No, this page always uses the first frame. To use another one, save every frame with the GIF frame extractor, then convert the frame you want.',
    },
  ],
  accepts: {
    kinds: ['image/gif'],
    action: 'Convert to JPG',
    intent: 'convert',
    relevance: 50,
    bestFor: ['image/gif'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg'] },
  preset: { of: 'image/image-converter', values: { format: 'jpeg' } },
});
