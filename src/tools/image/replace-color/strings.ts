import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/replace-color', {
  from: 'Color to replace',
  to: 'Replace with',
  mode: 'How',
  shade: 'Keep shading',
  hue: 'Hue only',
  solid: 'Solid color',
  modeHelp:
    'Keep shading moves every matched pixel by the same step, so light and shadow survive. Hue only turns the hue and keeps saturation and brightness.',
  tolerance: 'Tolerance',
  toleranceHelp: 'How different a pixel may be and still count as the color.',
  softness: 'Soft edge',
  softnessHelp: 'Blends pixels just past the tolerance, so edges do not turn jagged.',
  action: 'Replace color',
  dropImages: 'Drop an image here',
  dropHint: 'JPEG, PNG, WebP, GIF, BMP, AVIF, HEIC, and TIFF where your browser opens it',
  working: 'Replacing the color',
  nothingMatched: (color: string) => `No pixel in this image is close enough to ${color}.`,
  nothingMatchedHelp: 'Raise the tolerance, or check the color code against the picture.',
  greyHue:
    'Hue only needs a color with some saturation: grey, black and white have no hue to turn.',
  greyTarget:
    'Hue only needs a new color with some saturation: grey, black and white have no hue to turn to.',
  greyHueHelp: 'Choose Keep shading or Solid color to work with a grey.',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `Animated, ${width} × ${height} px: only the first frame is kept`,
});
