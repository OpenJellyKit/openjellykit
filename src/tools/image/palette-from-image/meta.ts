import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'palette-from-image',
  category: 'image',
  title: 'Palette From Image',
  description:
    'Turn a photo into a ready-to-paste palette of its five main colors as CSS variables, Sass, a Tailwind theme or JSON, ordered light to dark.',
  intro:
    'Starting a design from a photograph, a mood board or a client logo? Drop the picture here and its five main colors come back as CSS custom properties, ordered from light to dark, ready to paste into a stylesheet.\n\nChange the export to Sass variables, a Tailwind v4 theme block, a Tailwind v3 config or JSON, rename the variables, or ask for anything from two to sixteen colors. Each swatch also shows its share of the picture, so you can tell a background color from an accent.',
  keywords: [
    'color scheme from photo',
    'css variables from image',
    'tailwind colors from image',
    'design tokens',
    'mood board',
    'theme colors',
    'scss palette',
    'extract palette',
  ],
  faq: [
    {
      q: 'What do the exported variables look like?',
      a: 'With the name "palette" the CSS export is a :root block of --palette-1 to --palette-5, in the order shown. The Tailwind v4 export uses --color-palette-1 and so on inside @theme, which gives you classes such as bg-palette-1.',
    },
    {
      q: 'Why are the colors ordered light to dark?',
      a: 'A light-to-dark order maps naturally onto backgrounds, surfaces and text. Switch the order to "Most used first" to number the colors by how much of the picture they cover, or "By hue" to group them around the color wheel.',
    },
    {
      q: 'Will the palette have enough contrast for text?',
      a: 'Not necessarily: a photo can be all mid-tones. Check any pair you plan to use for text and background with a contrast checker before you ship it.',
    },
  ],
  related: [
    'image/dominant-color-extractor',
    'design/contrast-checker',
    'design/color-converter',
    'design/css-gradient-generator',
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a palette',
    intent: 'extract',
    relevance: 35,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['text/css', 'text/x-scss', 'application/json', 'text/javascript'] },
  preset: {
    of: 'image/dominant-color-extractor',
    values: { count: 5, order: 'lightness', format: 'css' },
  },
});
