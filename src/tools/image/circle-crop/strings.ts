import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/circle-crop', {
  zoom: 'Zoom',
  zoomHelp: '100% fits the circle to the shorter side of the picture.',
  x: 'Left or right',
  xHelp: 'Slides the circle from the left edge (−100) to the right edge (100).',
  y: 'Up or down',
  yHelp: 'Slides the circle from the top (−100) to the bottom (100).',
  size: 'Diameter',
  fullSize: 'Full resolution',
  pixels: (n: number) => `${n} px`,
  outline: 'Ring',
  outlineHelp: 'A ring around the edge, as a share of the diameter. 0 for none.',
  outlineColor: 'Ring colour',
  chooseAnImage: 'Choose a photo to crop to a circle',
  alt: (zoom: number) => `Your image cropped to a circle at ${zoom}% zoom`,
  badNumber: 'Zoom, position and ring must be numbers within their ranges.',
});
