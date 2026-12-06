import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-white-background',
  category: 'image',
  title: 'Remove White Background',
  description:
    'Turn the white or near-white parts of an image transparent, inside letters and shapes too, and download a PNG.',
  intro:
    'Scanned signatures, logos exported on white, clip art, diagrams and stamps usually come on a white page. This page clears every near-white pixel, including the holes in an a, e or o and the gaps enclosed by a drawing, so the result drops cleanly onto any coloured background.\n\nTolerance decides how grey or cream a pixel may be and still count as white; for a scan or a JPEG, a little tolerance absorbs paper texture and compression noise. Because white is removed everywhere, white details inside the subject go too. To keep them, switch Remove to Connected to the edges.',
  keywords: [
    'white to transparent',
    'transparent png',
    'remove white',
    'logo on white',
    'clear white pixels',
    'scan cleanup',
    'knock out white',
  ],
  faq: [
    {
      q: 'Will white parts of my logo disappear?',
      a: 'Yes, in this mode every near-white pixel goes, wherever it is. If the logo has white details you want to keep, set Remove to Connected to the edges: then only white that touches the border of the picture is cleared.',
    },
    {
      q: 'Why is there a light fringe around the edges?',
      a: 'Anti-aliased edges blend the subject into the white, so those pixels are pale but not white. Raise the tolerance a little, or the soft edge, to fade them out.',
    },
    {
      q: 'Can I remove a black or coloured background instead?',
      a: 'Yes. Choose the colour under Background colour, or let the tool find it from the edges of the picture.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Make white transparent',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: {
    of: 'image/remove-solid-background',
    values: { mode: 'global', pick: 'custom', color: '#ffffff' },
  },
});
