import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-canvas', {
  jpeg: 'JPEG',
  png: 'PNG',
  gif: 'GIF',
  webp: 'WebP',
  avif: 'AVIF',
  heic: 'HEIC',
  tiff: 'TIFF',
  bmp: 'BMP',
  ico: 'ICO',
  svg: 'SVG',
  jxl: 'JPEG XL',
  cannotOpen: (format: string) => `This browser cannot open ${format} images.`,
  cannotOpenDetail:
    'Safari opens TIFF files, which other browsers cannot. Otherwise save the picture as JPEG or PNG first.',
  damaged: (format: string) =>
    `This ${format} file is damaged or incomplete, so it cannot be opened.`,
  notAnImage: 'This file is not an image this tool can read.',
  notAnImageDetail: 'JPEG, PNG, GIF, WebP, AVIF, HEIC and BMP files open in every current browser.',
  tooManyPixels: (width: number, height: number) =>
    `This image is ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels, more than this browser can hold in memory.`,
  pixelLimit: (megapixels: string) => `The limit here is about ${megapixels} megapixels.`,
  openedSmaller: (width: number, height: number, openedWidth: number, openedHeight: number) =>
    `This device can open this ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixel picture only at ${openedWidth.toLocaleString('en-US')} × ${openedHeight.toLocaleString('en-US')}, so it cannot be processed at full size here.`,
  openedSmallerDetail:
    'Phone browsers shrink very large photos to save memory. Use a computer for this picture, or a smaller copy of it.',
  openedSmallerChoose: (width: number, height: number) =>
    `To continue on this device, choose a result of at most ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels. For the full size, use a computer.`,
  outputTooLarge: (width: number, height: number) =>
    `A ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixel result is more than this browser can draw.`,
  sideLimit: (side: string, megapixels: string) =>
    `Results can be at most ${side} pixels on a side and about ${megapixels} megapixels in all.`,
  noPixels: 'That image has no pixels.',
  badSize: 'Width and height must be whole numbers greater than zero.',
  cannotWrite: (format: string) => `This browser cannot save ${format} images.`,
  cannotWriteDetail: 'Choose JPEG or PNG, which every browser can save.',
  encodeFailed: 'The image could not be saved.',
});
