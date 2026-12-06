import { defineStrings } from '@/lib/strings';

export const s = defineStrings('social/profile-picture-maker', {
  chooseAPhoto: 'Choose a photo',
  photoHint: 'A photo of a face or a logo works best. It never leaves your device.',
  shape: 'Shape',
  circle: 'Circle',
  rounded: 'Rounded',
  square: 'Square',
  size: 'Size',
  sizeOption: (pixels: number) => `${pixels} × ${pixels} px`,
  zoom: 'Zoom',
  horizontal: 'Horizontal position',
  vertical: 'Vertical position',
  ringWidth: 'Ring width',
  ringHelp: 'A border around the picture, as a share of its width. 0 turns it off.',
  ringColor: 'Ring color',
  background: 'Background',
  backgroundHelp: 'Shows through when you zoom out or the photo has transparent parts.',
  transparentCorners: 'Transparent corners',
  cornersHelp: 'Off fills the corners with the background color instead.',
  alt: (shape: string, pixels: number) =>
    `Your photo as a ${shape} profile picture, ${pixels} pixels square`,
  shapeCircle: 'round',
  shapeRounded: 'rounded square',
  shapeSquare: 'square',
});
