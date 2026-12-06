import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'blur-image',
  category: 'image',
  title: 'Blur Image',
  description:
    'Soften a whole picture with a smooth Gaussian-style blur, from a gentle softening to a wash of colour.',
  intro:
    'Set the radius and the whole picture is blurred evenly, edges included. A radius of 1 or 2 pixels takes the edge off noise or harsh detail; 10 to 30 turns a photo into a soft background for text; larger values leave only broad patches of colour.\n\nThe blur is built from three box blurs, a standard approximation of a true Gaussian that runs in the same time at any radius. Transparent areas do not leak a dark fringe into the picture.',
  keywords: [
    'gaussian',
    'soften',
    'defocus',
    'smooth',
    'background',
    'bokeh',
    'out of focus',
    'fuzzy',
    'soft focus',
  ],
  faq: [
    {
      q: 'Can I blur only part of the picture, such as a face or a number plate?',
      a: 'No. This page blurs the whole picture evenly. Selecting a region by dragging a box is not available here yet.',
    },
    {
      q: 'What does the radius mean?',
      a: 'It is the spread (standard deviation) of the blur in pixels of the full-size picture. A large photo therefore needs a larger radius than a small one to look equally soft.',
    },
    {
      q: 'Is a blur safe for hiding text?',
      a: 'A light blur can sometimes be reversed or read. To hide something for good, cover it with a solid shape instead of blurring it.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Blur',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'blur', radius: 8 } },
});
