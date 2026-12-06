import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'css-pattern-generator',
  category: 'design',
  title: 'CSS Pattern Generator',
  description:
    'Make repeating dots, stripes, checks, grids and zigzags from CSS gradients alone, and copy the background rules.',
  intro:
    'Pick a pattern, set the tile size, thickness and two colors, and the preview repeats it across a panel as you adjust. The result is plain CSS: a few gradient layers with a background size, and no image file to host or load.\n\nStripes run horizontally, vertically or along either diagonal, and dots can be offset into a half-drop layout. Turn the background off to lay the pattern over a color, photo or gradient you already have.',
  keywords: [
    'background pattern',
    'polka dots',
    'striped background',
    'checkerboard',
    'gradient pattern',
    'repeating gradient',
    'css background',
    'no image',
  ],
  related: [
    'design/pattern-generator',
    'design/css-gradient-generator',
    'design/background-generator',
    'design/css-noise-generator',
    'design/color-converter',
  ],
  howItWorks: [
    'Each pattern is one square tile drawn with linear, radial or conic gradients that change color at hard stops instead of blending.',
    'background-size makes the browser repeat that tile across the element, and background-position offsets the layers that need it, such as the zigzag and staggered dots.',
    'The settings are kept in the page address, so a pattern can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'Why are there no waves here?',
      a: 'Gradients draw straight edges and circles well, but not smooth curves. For waves, use the pattern generator, which writes an SVG or PNG tile instead.',
    },
    {
      q: 'Do the edges look sharp at every size?',
      a: 'Straight stripes, grids and checks stay crisp. Diagonals and zigzags can look slightly stepped at small tile sizes because browsers do not smooth hard gradient stops. Dots get a one-pixel soft edge so they stay round.',
    },
    {
      q: 'Which browsers support this CSS?',
      a: 'Every current browser. Checks use conic-gradient, which has been supported in Chrome, Edge, Safari and Firefox since 2021.',
    },
  ],
});
