import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'jpg-to-gif',
  category: 'image',
  title: 'JPG to GIF Converter',
  description:
    'Turn JPG photos into still GIF images with a 256-colour palette and optional dithering, and see when a GIF ends up larger or coarser.',
  intro:
    'GIF is sometimes the only format an old upload form, a forum avatar field or a legacy system accepts. This page turns JPG photos into still GIFs, up to 300 at once, each with a palette of up to 256 colours chosen from that photo.\n\nA photo usually holds tens of thousands of colours, so a GIF can only approximate it. Dithering mixes palette colours in fine dots so skies and skin do not break into bands; you can switch it to a regular pattern or turn it off. GIF also compresses photos poorly, and the page tells you when a GIF came out larger than its JPG.',
  keywords: [
    'jpeg to gif',
    'photo to gif',
    'convert jpg',
    'jpg converter',
    'gif avatar',
    'dithering',
    'reduce colours',
    '256 colours',
  ],
  related: ['image/image-converter', 'image/gif-maker', 'image/image-compressor'],
  faq: [
    {
      q: 'Why is the GIF bigger than my JPG?',
      a: 'JPG compression is built for photographs; GIF compression is built for flat areas of one colour. In a dithered photo neighbouring pixels keep changing, so GIF finds little to repeat and the file often grows several times over. A lower colour count makes it smaller, at the cost of more visible dots.',
    },
    {
      q: 'Which dithering should I choose?',
      a: 'Diffusion, the default, gives the smoothest gradients and suits most photos. Pattern spreads a regular, even texture that some prefer for illustrations. None gives flat areas of colour, which suits pictures that already have few colours but shows bands in skies and shadows.',
    },
    {
      q: 'How large a photo can I convert?',
      a: 'Up to 4096 px on its longer side, the most the GIF writer on this page takes; a larger photo is refused, and the page says its size. Phones in their high-resolution modes often save larger photos, so resize those first, which also keeps the GIF a sensible size.',
    },
    {
      q: 'Is the camera information kept?',
      a: 'No. The photo is turned the right way up using its rotation tag and redrawn, and only its pixels are written, so EXIF data such as GPS position, camera model and date is not carried into the GIF.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg'],
    action: 'Convert to GIF',
    intent: 'convert',
    relevance: 35,
    bestFor: ['image/jpeg'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/gif'] },
  preset: { of: 'image/image-converter', values: { format: 'gif' } },
});
