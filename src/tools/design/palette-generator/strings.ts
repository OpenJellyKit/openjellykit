import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/palette-generator', {
  base: 'Base color',
  harmony: 'Harmony',
  complementary: 'Complementary (2)',
  analogous: 'Analogous (3)',
  triadic: 'Triadic (3)',
  split: 'Split complementary (3)',
  tetradic: 'Tetradic (4)',
  square: 'Square (4)',
  monochromatic: 'Monochromatic (5)',
  scales: 'Tint and shade scales',
  scalesHelp: 'Eleven steps per color, 50 (lightest) to 950 (darkest).',
  name: 'Name',
  nameHelp: 'Used for the CSS variables and keys. Letters, digits and hyphens.',
  namePlaceholder: 'brand',
  paletteLabel: 'Palette',
  scaleOf: (name: string) => `Scale of ${name}`,
  yours: ', your color',
  greyNote:
    'Your base color is a neutral grey, which has no hue to turn, so every hue harmony gives the same grey. Pick a color with some saturation, or use the monochromatic harmony.',
  css: 'CSS variables',
  tailwind: 'Tailwind v4 theme',
  json: 'JSON',
});
