import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'laptop-mockup',
  category: 'image',
  title: 'Laptop Mockup Generator',
  description:
    'Place a desktop screenshot on the screen of a generic laptop, face on or with the lid tilted back in perspective.',
  intro:
    'Product pages and case studies often show software on the device it runs on. Choose a desktop screenshot and it appears on the screen of a generic laptop, with a bezel, a small camera and a base with a thumb notch. Choose the body color to suggest silver, space grey or anything else.\n\nUse the lid tilt slider to lean the screen back in true perspective, so the top recedes the way a real lid does, or leave it at zero for a flat, face-on view. Add a shadow and padding, or a transparent background, and save a PNG.',
  keywords: [
    'macbook mockup',
    'notebook mockup',
    'website mockup',
    'device frame',
    'perspective mockup',
    'desktop screenshot',
    'portfolio image',
    'product shot',
  ],
  faq: [
    {
      q: 'Is the laptop a real model?',
      a: 'No. It is an original, generic drawing made of simple shapes, with no brand logos, so it suits any product and any screenshot shape.',
    },
    {
      q: 'How does the tilt work?',
      a: 'The lid is drawn flat, then redrawn row by row narrower towards the top, as a lid leaning back from you would look. Up to 30 degrees is offered; more starts to hide the screenshot.',
    },
    {
      q: 'Does tilting make the screenshot blurry?',
      a: 'Slightly, since every row is resampled to its new width. For the sharpest result keep the tilt at zero; the face-on view keeps the screenshot pixel for pixel.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Put on a laptop',
    intent: 'create',
    relevance: 15,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/browser-mockup', values: { frame: 'laptop' } },
});
