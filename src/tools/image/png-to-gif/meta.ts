import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'png-to-gif',
  category: 'image',
  title: 'PNG to GIF Converter',
  description:
    'Turn PNG images into still GIFs that keep hard-edged transparency, with a warning when soft edges or extra colours cannot survive.',
  intro:
    'Some places still take only GIF: older forum software, email signatures, legacy content systems and a few chat tools. This page turns PNG files into still GIFs, one or hundreds at a time, and keeps transparent areas see-through.\n\nPNG can be partly transparent and hold millions of colours; GIF cannot. A pixel at least half opaque becomes solid and the rest becomes clear, and a picture with more colours than fit is reduced to a palette. After converting, the page names each file that lost soft edges or colours, so you know which ones to check.',
  keywords: [
    'transparent gif',
    'logo to gif',
    'gif for email signature',
    'convert png',
    'png converter',
    'save as gif',
    'gif palette',
    'pngs to gif',
  ],
  related: ['image/gif-maker', 'image/image-converter', 'image/gif-to-png'],
  faq: [
    {
      q: 'Why do the edges of my logo look jagged as a GIF?',
      a: 'Smooth edges in a PNG are made of partly transparent pixels, and GIF only knows fully clear or fully solid. Pixels at least half opaque stay solid in their own colour and the rest become clear, so a soft fade turns into a hard edge. The page tells you how many pixels this affected in each file.',
    },
    {
      q: 'Will my PNG keep its exact colours?',
      a: 'Yes, if it uses no more than 256 colours (255 when it has transparent areas). Flat logos, icons and simple diagrams usually do, and then every colour is kept exactly. A picture with more colours is reduced to a palette chosen from the picture itself, with dithering to soften banding.',
    },
    {
      q: 'Can I make one animated GIF from several PNGs?',
      a: 'Not on this page: each PNG becomes its own still GIF. To join pictures into one animation with a delay between them, use the GIF maker.',
    },
  ],
  accepts: {
    kinds: ['image/png'],
    action: 'Convert to GIF',
    intent: 'convert',
    relevance: 45,
    bestFor: ['image/png'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/gif'] },
  preset: { of: 'image/image-converter', values: { format: 'gif' } },
});
