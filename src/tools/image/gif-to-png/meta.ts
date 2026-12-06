import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gif-to-png',
  category: 'image',
  title: 'GIF to PNG Converter',
  description:
    'Save the first frame of each GIF as a PNG still, keeping its transparency, for one file or a batch, with animated GIFs marked in the list.',
  intro:
    'Need a still image from a GIF for a thumbnail, a slide or an editor that will not take GIF? This page saves the first frame of each GIF as a PNG, with transparent areas kept transparent.\n\nAnimated GIFs are marked as such in the list before you convert, because only their first frame is kept. To get every frame as separate pictures, use the GIF frame extractor instead.',
  keywords: ['gif still', 'first frame', 'convert gif', 'gif converter', 'freeze gif', 'gif image'],
  related: ['media/gif-frame-extractor', 'image/image-converter', 'image/gif-resizer-optimizer'],
  faq: [
    {
      q: 'Can I get all the frames of an animated GIF?',
      a: 'Not on this page: it keeps the first frame only, and says so beside each animated file. The GIF frame extractor saves every frame.',
    },
    {
      q: 'Will the colours change?',
      a: 'No. A GIF has at most 256 colours and PNG can hold all of them exactly, so the still looks the same as the first frame.',
    },
  ],
  accepts: {
    kinds: ['image/gif'],
    action: 'Convert to PNG',
    intent: 'convert',
    relevance: 55,
    bestFor: ['image/gif'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/image-converter', values: { format: 'png' } },
});
