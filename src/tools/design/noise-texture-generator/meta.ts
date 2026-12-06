import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'noise-texture-generator',
  category: 'design',
  title: 'Noise Texture Generator',
  description:
    'Make grainy noise textures in grey, color or a single tint, at any strength and grain size, and save them as PNG.',
  intro:
    'Random noise gives flat backgrounds, mockups and illustrations a printed, tactile feel. Set the size, the grain, the strength and the color of the specks, and the preview shows the exact pixels you will download.\n\nTurn the background off to get grain with transparency, ready to lay over anything in a design tool. The seed makes a texture repeatable: the same settings and seed always give the same image.',
  keywords: [
    'grain texture',
    'film grain',
    'static',
    'dither',
    'grainy background',
    'random pixels',
    'png texture',
    'overlay',
  ],
  related: [
    'design/css-noise-generator',
    'design/pattern-generator',
    'design/background-generator',
    'design/css-gradient-generator',
  ],
  howItWorks: [
    'A seeded random number generator gives every grain-sized block of pixels its own value from 0 to 255.',
    'Grey noise uses one value for all three channels; colored noise draws each channel separately; one-color noise uses the value as the opacity of your speck color.',
    'The noise is mixed into the background color at the chosen strength, or kept as transparency when the background is off, and written straight to a canvas in your browser.',
  ],
  faq: [
    {
      q: 'How large can the texture be?',
      a: 'Up to 2048 by 2048 pixels. That is enough to cover most screens without visible repeats, and it stays inside the canvas limits of phones.',
    },
    {
      q: 'Does the texture tile seamlessly?',
      a: 'Yes. Every block is independent of its neighbours, so placing copies side by side shows no edge, as long as the grain size divides the width and height evenly.',
    },
    {
      q: 'Why does a JPEG lose the transparency?',
      a: 'JPEG cannot store transparency, so the clear areas come out black. Save as PNG when the background is turned off. JPEG compression also softens fine grain.',
    },
  ],
  produces: { kinds: ['image/png', 'image/jpeg'] },
});
