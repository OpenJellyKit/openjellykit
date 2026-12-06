import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'emboss-effect',
  category: 'image',
  title: 'Emboss Effect',
  description:
    'Make a picture look pressed into metal or paper: a grey relief whose edges catch the light, with a light angle and depth you control.',
  intro:
    'The emboss effect turns a picture into a grey relief. Flat areas become an even mid-grey, and every edge looks raised on the side facing the light and sunk on the side away from it, like a coin, a stamped seal or a letterpress card.\n\nTurn the light angle to change which edges catch the light, and raise the depth to make the relief stronger. Logos and bold shapes give the cleanest results; busy photos give a textured, etched look.',
  keywords: ['relief', 'stamped', 'raised', 'debossed', 'metal', 'letterpress', 'bevel', 'carved'],
  faq: [
    {
      q: 'Why is the result grey?',
      a: 'An emboss shows shape, not colour: each pixel becomes mid-grey plus or minus the change in brightness along the light direction. Tint it afterwards with the tint effect if you want a gold or bronze finish.',
    },
    {
      q: 'Which angle gives the usual look?',
      a: '135°, light from the top left, is how most people expect raised shapes to be lit. Turning it to 315° (bottom right) makes the same shapes look pressed in.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Emboss',
    intent: 'edit',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'emboss' } },
});
