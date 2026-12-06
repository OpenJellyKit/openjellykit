import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/css-gradient-generator', {
  typeLabel: 'Type',
  linear: 'Linear',
  radial: 'Radial',
  conic: 'Conic',
  angle: 'Angle',
  deg: 'deg',
  shape: 'Shape',
  circle: 'Circle',
  ellipse: 'Ellipse',
  startColor: 'Start color',
  addAMiddleColor: 'Add a middle color',
  middleColor: 'Middle color',
  middlePosition: 'Middle position',
  endColor: 'End color',
  blendColorsIn: 'Blend colors in',
  oklchSmoothVivid: 'OKLCH (smooth, vivid)',
  srgbClassic: 'sRGB (classic)',
  hslAroundTheHueWheel: 'HSL (around the hue wheel)',
  gradientValue: 'Gradient value',
  and: (start: string, middle: string, end: string) => `${start}, ${middle} and ${end}`,
  fromTo: (start: string, end: string) => `${start} to ${end}`,
  gradient: (value: string | undefined, value2: string, colors: string) =>
    `${value}${value2} gradient, ${colors}`,
});
