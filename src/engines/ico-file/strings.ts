import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/ico-file', {
  noImages: 'An icon file needs at least one image.',
  tooManyImages: (max: number) => `An icon file can hold at most ${max} images.`,
  badSize: (width: number, height: number) =>
    `An icon image must be from 1 to 256 pixels a side; this one is ${width} × ${height}.`,
  notPng: 'Each image in an icon file must be a PNG.',
  duplicateSize: (width: number, height: number) =>
    `The icon already has a ${width} × ${height} image.`,
  notIco: 'This is not an icon (.ico) file.',
  damaged: 'This icon file is damaged: an image points past the end of the file.',
});
