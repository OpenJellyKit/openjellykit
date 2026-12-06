import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-border-frame', {
  border: 'Border',
  borderHelp: 'Width of the band around the photo, as a share of its shorter side.',
  borderColor: 'Border color',
  radius: 'Rounded corners',
  radiusHelp: 'Corner radius of the frame, as a share of the shorter side. 0 for square.',
  space: 'Space around',
  spaceHelp: 'Background around the frame, as a share of the shorter side.',
  background: 'Background color',
  transparent: 'Transparent background',
  transparentHelp: 'Keeps the space around see-through. Save as PNG or WebP to keep it.',
  shadow: 'Shadow softness',
  shadowHelp: 'Blur of the drop shadow, as a share of the shorter side. 0 for none.',
  shadowOffset: 'Shadow drop',
  shadowOpacity: 'Shadow strength',
  percent: '%',
  chooseAnImage: 'Choose a photo to frame',
  alt: (border: string, space: string) =>
    `Preview of your photo with a ${border}% border and ${space}% space around it`,
});
