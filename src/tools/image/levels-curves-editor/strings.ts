import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/levels-curves-editor', {
  channel: 'Channel',
  rgb: 'RGB',
  red: 'Red',
  green: 'Green',
  blue: 'Blue',
  channelHelp: 'RGB adjusts all three channels together; a single channel shifts the colour.',
  inBlack: 'Input black',
  inWhite: 'Input white',
  gamma: 'Midtones (gamma)',
  gammaHelp: 'Above 1 brightens the midtones, below 1 darkens them.',
  outBlack: 'Output black',
  outWhite: 'Output white',
  curveShadows: 'Curve: shadows (input 64)',
  curveMidtones: 'Curve: midtones (input 128)',
  curveHighlights: 'Curve: highlights (input 192)',
  curveHelp:
    'Where each input level ends up. Raise shadows and lower highlights for less contrast.',
  chooseImage: 'Choose a photo to adjust',
  chooseHint: 'The preview updates as you move the sliders. Download the result below it.',
  alt: (channel: string) => `The photo with the current levels and curves; ${channel} selected.`,
  curveTitle: (channel: string) => `${channel} tone curve`,
  curveAlt: (channel: string, shadows: number, midtones: number, highlights: number) =>
    `${channel} tone curve: input 64 becomes ${shadows}, 128 becomes ${midtones}, 192 becomes ${highlights}.`,
  curveNote:
    'The line shows the combined effect of Levels and the curve for this channel, input along the bottom and output up the side. The dashed diagonal is no change.',
});
