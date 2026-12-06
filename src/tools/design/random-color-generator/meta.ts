import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'random-color-generator',
  category: 'design',
  title: 'Random Color Generator',
  description:
    'Generate one random color or up to 100 at once as HEX, RGB or HSL, limited to the hues, saturation and lightness you choose.',
  intro:
    'Press Generate for a random color, shown as a swatch with its HEX, RGB and HSL values ready to copy, or ask for up to 100 at once and download them as a text file.\n\nNarrow the result when you need to: a hue range such as 180° to 260° for blues and teals, or one that wraps through red such as 330° to 30°, and minimum and maximum saturation and lightness for pastels, darks or muted tones.',
  keywords: [
    'random hex color',
    'color picker',
    'colour',
    'random rgb',
    'random hsl',
    'pastel',
    'color idea',
    'inspiration',
    'hex code',
  ],
  related: [
    'design/palette-generator',
    'design/color-converter',
    'design/contrast-checker',
    'design/css-gradient-generator',
  ],
  howItWorks: [
    'Each color is drawn as whole-number HSL values: a hue from the range you set (wrapping past 360° when the end is lower than the start), then a saturation and a lightness from their ranges.',
    'Every allowed value is equally likely. The numbers come from the browser’s cryptographic random generator, with rejection sampling so that no value is favoured.',
    'The HSL color is converted to RGB with the CSS formula and rounded to 8 bits per channel, which also gives the HEX code.',
  ],
  faq: [
    {
      q: 'Why are so many colors dull or very dark?',
      a: 'With the full ranges, every saturation and lightness is equally likely, and many of those combinations are greys, near-blacks and near-whites. Raise the lowest saturation to about 50% and keep lightness between 35% and 75% for livelier colors.',
    },
    {
      q: 'How do I get pastel colors?',
      a: 'Set saturation to roughly 40% to 80% and lightness to 80% to 90%. For dark, rich colors try lightness 15% to 35% with saturation above 60%.',
    },
    {
      q: 'Is the HSL value exact?',
      a: 'Yes, the HSL value is the one that was drawn. The RGB and HEX values are that color rounded to whole 8-bit channels, which is what screens display.',
    },
  ],
});
