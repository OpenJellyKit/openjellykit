import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/image-dithering', {
  method: 'Method',
  floydSteinberg: 'Floyd–Steinberg (smooth)',
  atkinson: 'Atkinson (crisp, high contrast)',
  ordered: 'Ordered (8 × 8 pattern)',
  palette: 'Palette',
  mono: 'Black and white (1-bit)',
  gray4: '4 greys (2-bit)',
  green4: 'Handheld green (4 shades)',
  rgb8: '8 primary colours',
  adaptive: 'Picked from the picture',
  custom: 'Custom colours',
  colors: 'Number of colours',
  customColors: 'Colours',
  customHelp: 'Hex codes separated by spaces or commas, 2 to 32 of them.',
  pixelSize: 'Pixel size',
  pixelSizeHelp: 'Above 1 dithers in larger blocks for a chunky, low-resolution look.',
  px: 'px',
  action: 'Dither images',
  dropImagesHere: 'Drop images here',
  working: 'Dithering',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
  notAColor: (token: string) =>
    `“${token}” is not a colour. Write colours as hex codes like #1a2b3c.`,
  tooFewColors: 'Enter at least 2 colours for a custom palette.',
  tooManyColors: (max: number) => `A custom palette can have at most ${max} colours.`,
});
