import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'color-converter',
  category: 'design',
  title: 'Color Converter',
  description:
    'Convert a color between HEX, RGB, HSL, HWB, OKLCH, LAB and CMYK, with a copy button for each and its contrast against white and black.',
  intro:
    'Type or pick a color in any CSS notation and get it in every other one: HEX, RGB, HSL, HWB, the perceptual OKLCH and OKLab spaces, CIE LAB and LCH, and an approximate CMYK. Each value is formatted as valid CSS and has its own copy button.\n\nThe contrast ratios against white and black tell you at a glance which text color will be readable on it under WCAG.',
  keywords: [
    'hex to rgb',
    'rgb to hex',
    'hsl',
    'oklch',
    'oklab',
    'lab',
    'cmyk',
    'colour',
    'color picker',
    'contrast ratio',
    'css color',
    'wcag',
  ],
  related: [
    'design/css-gradient-generator',
    'design/contrast-checker',
    'design/palette-generator',
    'calc/unit-converter',
  ],
  howItWorks: [
    'The input is parsed as a CSS color: a hex code, a named color, or a function such as rgb(), hsl() or oklch(). Out-of-range values in rgb(), hsl() and hwb() are clamped, as a browser clamps them.',
    'It is converted through linear-light sRGB into each target color space using the standard CSS Color Level 4 formulas.',
    'Contrast is the WCAG 2 ratio of relative luminance between your color and pure white or black. A translucent color is measured at its worst: under white text as if the page behind it were white, and under black text as if it were black.',
  ],
  faq: [
    {
      q: 'Why should I care about OKLCH?',
      a: 'In OKLCH, equal changes in lightness look equally large to the eye, and hue stays stable as you lighten or darken. That makes it much easier to build palettes and accessible color scales than with HSL.',
    },
    {
      q: 'How accurate is the CMYK value?',
      a: 'It is the simple mathematical conversion with no ink or paper profile, so treat it as a starting point. For print work, convert with the ICC profile your printer specifies.',
    },
    {
      q: 'What does "outside sRGB" mean?',
      a: 'Wide-gamut notations such as oklch() can describe colors that ordinary screens cannot show. The HEX, RGB and HSL values are then the nearest displayable color rather than an exact match.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Convert color',
    intent: 'convert',
    relevance: 70,
    text: ['color'],
  },
});
