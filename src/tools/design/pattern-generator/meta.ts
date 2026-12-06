import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pattern-generator',
  category: 'design',
  title: 'Seamless Pattern Generator',
  description:
    'Design seamless geometric tiles (waves, dots, grids, stripes, checks, zigzags) and save them as SVG or PNG.',
  intro:
    'Choose a pattern, set the tile size, line thickness and colors, and the preview shows the tile repeated so you can check that the edges meet. Save one tile to use as a repeating background, or a larger swatch of up to eight by eight tiles.\n\nSVG stays sharp at any size and is usually only a few hundred bytes. PNG suits slide decks, documents and design tools that do not take SVG, and can keep a transparent background.',
  keywords: [
    'seamless tile',
    'geometric pattern',
    'wave pattern',
    'polka dot',
    'grid paper',
    'svg pattern',
    'png pattern',
    'repeating background',
    'texture',
  ],
  related: [
    'design/css-pattern-generator',
    'design/noise-texture-generator',
    'design/background-generator',
    'design/css-gradient-generator',
    'design/svg-optimizer',
  ],
  howItWorks: [
    'Each pattern is defined once as shapes inside a square tile. Shapes that cross an edge, such as staggered dots and waves, are cut at the tile border so the next tile continues them.',
    'The SVG tile holds those shapes directly; the swatch wraps them in an SVG pattern element. The PNG is drawn tile by tile on a canvas in your browser.',
    'The same definitions drive the CSS pattern generator, so a pattern looks the same whichever tool made it.',
  ],
  faq: [
    {
      q: 'How do I use the tile as a background?',
      a: 'Save the single tile (set tiles across to 1) and use it with background-image and background-repeat, or in any design tool that fills a shape with a repeating image.',
    },
    {
      q: 'How large can the image be?',
      a: 'Tiles go up to 400 pixels and up to eight across, so the largest PNG is 3200 pixels square. Larger canvases fail silently on some phones, so the tool stays below that.',
    },
    {
      q: 'Why does a JPEG lose the transparent background?',
      a: 'JPEG has no transparency, so the clear areas come out black. Choose PNG or SVG when the background is turned off.',
    },
  ],
  produces: { kinds: ['image/svg+xml', 'image/png', 'image/jpeg'] },
});
