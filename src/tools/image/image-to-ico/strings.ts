import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-to-ico', {
  size: (px: number) => `${px} × ${px}`,
  help16: 'Browser tabs and bookmarks.',
  help32: 'Taskbars and high-density tabs.',
  help48: 'Windows desktop and site shortcuts.',
  help256: 'Large Windows icons; stored compactly as PNG.',
  fit: 'Non-square pictures',
  contain: 'Fit whole',
  cover: 'Fill and crop',
  fitHelp: 'Fit whole leaves transparent bars; Fill and crop trims the longer sides.',
  makeIcons: 'Make ICO files',
  dropImagesHere: 'Drop PNG, JPEG or SVG images here',
  decoding: 'Opening the image',
  drawing: (px: number) => `Drawing ${px} × ${px}`,
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  noSizes: 'Choose at least one icon size.',
  badSize: 'Icon sizes must be whole numbers from 1 to 256.',
  notPng: 'An icon image could not be saved as PNG.',
  tooLarge: 'The icon would be larger than the ICO format allows.',
});
