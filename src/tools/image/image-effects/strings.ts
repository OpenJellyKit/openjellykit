import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-effects', {
  effect: 'Effect',
  look: 'Photo look',
  blur: 'Blur',
  colorize: 'Tint',
  duotone: 'Duotone',
  edges: 'Edge detection',
  emboss: 'Emboss',
  grain: 'Film grain',
  gamma: 'Gamma',
  grayscale: 'Black and white',
  vignette: 'Vignette',

  lookName: 'Look',
  noir: 'Noir',
  warm: 'Warm',
  matte: 'Matte',
  fade: 'Fade',
  vivid: 'Vivid',
  intensity: 'Intensity',
  intensityHelp: 'How much of the look to apply: 0 is the original photo.',
  percent: '%',

  radius: 'Radius',
  radiusHelp: 'The spread of the blur (its standard deviation), in pixels of the full-size image.',
  px: 'px',

  tint: 'Tint colour',
  strength: 'Strength',
  strengthHelp: 'Mid-tones take the tint colour; blacks and whites stay as they are.',

  shadow: 'Shadow colour',
  highlight: 'Highlight colour',

  threshold: 'Threshold',
  thresholdHelp: 'Above 0, edges at least this strong become pure white and the rest black.',
  invert: 'Dark lines on white',

  angle: 'Light angle',
  angleHelp: 'Where the light comes from: 0° is the right, 90° the top, 135° the top left.',
  degrees: '°',
  depth: 'Depth',

  amount: 'Amount',
  grainSize: 'Grain size',
  grainColor: 'Grain',
  mono: 'Monochrome',
  color: 'Colour',

  gammaValue: 'Gamma',
  gammaHelp: 'Above 1 brightens the mid-tones, below 1 darkens them. Black and white stay put.',

  mix: 'Channel mix',
  rec709: 'Luminance (Rec. 709)',
  rec601: 'Luma (Rec. 601)',
  average: 'Equal average',
  custom: 'Custom mix',
  mixHelp:
    'Rec. 709 matches how bright colours look on a screen; custom lets you weigh each channel.',
  red: 'Red',
  green: 'Green',
  blue: 'Blue',

  vignetteAmount: 'Amount',
  vignetteAmountHelp: 'How far the outer edge moves toward black or white: 100 reaches it fully.',
  vignetteSize: 'Clear centre',
  vignetteSizeHelp:
    'Radius of the untouched middle, as a share of the way from the centre to a corner.',
  vignetteSoftness: 'Softness',
  vignetteSoftnessHelp: 'Width of the fade from the clear centre to the edge: 0 is a hard ring.',
  vignetteTone: 'Edges',
  vignetteDark: 'Darken',
  vignetteLight: 'Lighten',

  chooseAnImage: 'Choose an image',
  chooseHint: 'JPEG, PNG, WebP and other formats your browser opens. It stays on your device.',
  alt: (effect: string) => `Preview of your image with the ${effect} effect`,
});
