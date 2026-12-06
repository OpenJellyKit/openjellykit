import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'halftone-effect',
  category: 'image',
  title: 'Halftone Effect',
  description:
    'Turn a picture into a printed dot screen, choosing dot size, screen angle and colours, and save it as PNG or scalable SVG.',
  intro:
    'Give a photo the look of a newspaper print, a comic panel or a screen-printed poster. The picture is covered with a grid of round dots, each sized so that dark areas get big dots that merge into solid ink and light areas get small ones or none at all.\n\nChoose the dot size, the angle of the screen (45° is the traditional one for black ink) and the colours of the dots and the paper, or leave the paper transparent. Save as PNG at the size of the original, or as SVG, which stays sharp at any size and can be recoloured in a vector editor. This is a single-ink screen; it does not separate colours into CMYK.',
  keywords: [
    'dot screen',
    'newspaper print',
    'comic dots',
    'pop art',
    'ben day dots',
    'screen print',
    'vector dots',
    'svg dots',
    'print effect',
    'dotted portrait',
  ],
  related: [
    'image/threshold-image',
    'image/pixel-art-effect',
    'image/posterize-image',
    'image/duotone-effect',
    'image/image-to-ascii',
    'image/image-effects',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'A square grid of dot centres, the chosen dot size apart, is laid over the picture and rotated by the screen angle around its centre.',
    'For each cell, 16 points spread across it are sampled and their darkness averaged, using the Rec. 601 brightness weights. Transparent pixels count as paper.',
    'Each dot is sized so that the ink it leaves covers that share of its cell, allowing for where neighbouring dots overlap, so a fully dark area becomes solid ink with no paper showing.',
    'For PNG the dots are drawn with smooth edges at the original size; for SVG each dot is written as a circle, with positions rounded to a hundredth of a pixel.',
  ],
  faq: [
    {
      q: 'Should I choose PNG or SVG?',
      a: 'SVG if you will print the result large, cut it on a plotter or edit it in a vector program: every dot is a real circle, so it stays sharp at any size. PNG if you just want a picture to share. Fine screens on big photos make very large SVG files, so the SVG option has a limit of 400,000 dots.',
    },
    {
      q: 'Can it make a colour (CMYK) halftone?',
      a: 'No. It makes a single-ink screen in the dot colour you choose, based on brightness. Colour halftones need the picture split into cyan, magenta, yellow and black, each screened at its own angle, which this tool does not do.',
    },
    {
      q: 'Why do my dots look like a solid area in dark parts?',
      a: 'That is intended: in fully dark cells the dots grow until they overlap their neighbours, just as ink does in a real print, so blacks stay black. Choose a larger dot size to see the pattern more clearly.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each file can be up to 200 MB and 40 megapixels (less on browsers with a smaller canvas, such as Safari on iPhone). A screen may have up to 4 million dots; if your settings would need more, you are asked to choose a larger dot size.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Halftone',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/svg+xml'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
