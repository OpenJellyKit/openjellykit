import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'palette-generator',
  category: 'design',
  title: 'Color Palette Generator',
  description:
    'Build a harmonious color palette and 50 to 950 tint and shade scales from one base color, as CSS, Tailwind or JSON.',
  intro:
    'Pick a base color and a harmony (complementary, analogous, triadic, split complementary, tetradic, square or monochromatic) and get a palette that belongs together, each color with an optional scale of eleven tints and shades.\n\nHues are turned on the perceptual OKLCH wheel rather than the HSL one, so the colors keep the same apparent lightness and strength as your base. Copy or download the result as CSS custom properties, a Tailwind v4 theme block, or JSON.',
  keywords: [
    'color scheme',
    'colour palette',
    'color harmony',
    'complementary colors',
    'analogous',
    'triadic',
    'tints and shades',
    'color scale',
    'design tokens',
    'tailwind colors',
    'oklch',
    'brand colors',
  ],
  related: [
    'design/color-converter',
    'design/contrast-checker',
    'design/random-color-generator',
    'design/color-blindness-simulator',
    'design/css-gradient-generator',
  ],
  howItWorks: [
    'Your base color is converted to OKLCH, which describes a color by lightness, chroma (strength) and hue in a way that matches how people see.',
    'Each harmony turns the hue by fixed angles, for example 120° and 240° for triadic, keeping lightness and chroma. The monochromatic harmony keeps the hue and changes lightness instead.',
    'Where a turned color cannot be shown on an ordinary screen, its chroma is lowered until it fits, so hue and lightness stay true.',
    'Each scale runs from step 50 to 950 at fixed lightness levels. The step closest to the color itself is the color exactly, marked with a dot.',
  ],
  faq: [
    {
      q: 'Why do my colors look different from other palette tools?',
      a: 'Many tools turn the hue in HSL, where yellow looks much lighter than blue at the same settings. This tool uses OKLCH, so a triadic or square palette keeps an even visual weight.',
    },
    {
      q: 'Which Tailwind version is the export for?',
      a: 'The Tailwind export is a v4 @theme block of --color-* variables. For Tailwind v3, paste the JSON into the colors section of your config: each color has a DEFAULT and its 50 to 950 steps.',
    },
    {
      q: 'Are the scale steps accessible on white or black?',
      a: 'Not automatically. The steps are evenly spaced in lightness, so lighter steps suit backgrounds and darker ones suit text, but check each pair you use with the contrast checker.',
    },
    {
      q: 'Is my palette saved?',
      a: 'No. Nothing leaves your browser. The settings are kept in the page address, so you can bookmark or share a link that rebuilds the same palette.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Build a palette',
    intent: 'create',
    relevance: 55,
    text: ['color'],
  },
});
