import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'lut-color-grading',
  category: 'image',
  title: 'LUT Color Grading for Photos',
  description:
    'Apply a .cube LUT, or one of five built-in looks, to your photos with an intensity slider, and download the graded images.',
  intro:
    "A LUT (lookup table) is a color grade saved as a file: the same look a video editor or photo app applies, ready to reuse on any picture. Add your photos together with one .cube file, 1D or 3D, and every photo is graded through it. With no .cube file, choose one of the built-in looks instead: warm, cool, teal and orange, faded film or bleach bypass.\n\nThe intensity slider mixes the grade with the original, so a strong LUT can be dialled back to a hint. Colors between the table's points are blended from the eight nearest ones, the way editing programs do it, so gradients stay smooth.",
  keywords: [
    'cube file',
    '3d lut',
    'apply lut to image',
    'color grade',
    'film look',
    'photo preset',
    'lookup table',
    'teal and orange',
    'colour grading',
  ],
  related: [
    'image/image-filters',
    'image/sepia-filter',
    'image/duotone-effect',
    'image/film-grain',
    'image/gamma-correction',
    'image/colorize-image',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The .cube file is read as text: its size, its input range (DOMAIN_MIN and DOMAIN_MAX, or the input ranges some programs write) and its rows of colors, with red changing fastest. A file with both a 1D and a 3D table applies the 1D one first.',
    "Each photo is decoded in your browser, turned upright, and graded in a background worker. A pixel's color is looked up between the eight nearest points of the table and blended from them (trilinear interpolation).",
    'The intensity mixes the graded color with the original. Transparency is kept, and each photo is saved in its own format where your browser can write it, and as PNG otherwise.',
  ],
  faq: [
    {
      q: 'Where do I get .cube files?',
      a: 'Most video and photo editors can export a grade as a .cube LUT, and many camera makers publish LUTs for their log profiles. Any file in the standard .cube text format works here, from 2 to 128 points a side.',
    },
    {
      q: 'My photos look washed out or too contrasty. Why?',
      a: 'A LUT is made for a particular kind of input. A LUT meant for flat camera log footage expects a flat picture and over-corrects an ordinary photo. Lower the intensity, or use a LUT made for standard images.',
    },
    {
      q: 'Can I use a LUT on many photos at once?',
      a: 'Yes. Add up to 99 photos together with one .cube file, and download them one by one or all together as a ZIP.',
    },
    {
      q: 'Are .3dl, .look or Hald CLUT images supported?',
      a: 'No, only the .cube text format. It is the most widely exported LUT format, and most programs that use the others can also save .cube.',
    },
    {
      q: 'Is anything uploaded?',
      a: 'No. The LUT is read and every photo is graded in this browser tab; nothing is sent over the network.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'text/x-cube-lut'],
    action: 'Apply a LUT',
    intent: 'edit',
    relevance: 15,
    demoteWhen: ['undecodable'],
    mixedKinds: true,
    mustInclude: ['image:raster'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  limits: {
    maxInputBytes: 100 * 1024 * 1024,
    maxFiles: 100,
    warnBytes: 30 * 1024 * 1024,
  },
});
