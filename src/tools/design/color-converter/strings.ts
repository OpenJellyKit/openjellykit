import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/color-converter', {
  color: 'Color',
  n0b7c78Rgb11124120: '#0b7c78, rgb(11 124 120), teal…',
  anyCssColorHex: 'Any CSS color: hex, rgb(), hsl(), hwb(), oklch(), lab() or a color name.',
  conversions: 'Conversions',
  pickAColor: 'Pick a color',
  swatchOf: (hex: string) => `Swatch of ${hex}`,
  noValidColor: 'No valid color',
  enterAColor: 'Enter a color.',
  thatIsNotA: 'That is not a color this tool recognises.',
  try0b7c78Rgb11:
    'Try #0b7c78, rgb(11 124 120), hsl(178 84% 26%), oklch(52% 0.09 190) or a name such as teal.',
  aaForLargeTextOnly: 'AA for large text only',
  fails: 'Fails',
  thisColorIsOutside:
    'This color is outside sRGB. HEX, RGB, HSL, HWB and CMYK show the nearest displayable color.',
  forScreens: 'For screens',
  perceptual: 'Perceptual',
  oklab: 'OKLab',
  forPrintApproximate: 'For print (approximate)',
  contrastAsABackground: 'Contrast as a background',
  withWhiteText: 'With white text',
  withBlackText: 'With black text',
  translucentContrast:
    'This color is translucent, so its contrast depends on what shows through it. Each ratio is the lowest it can be: white text measured over a white backdrop, black text over a black one.',
});
