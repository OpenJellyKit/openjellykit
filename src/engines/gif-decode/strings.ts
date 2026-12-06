import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/gif-decode', {
  notGif: 'This file is not a GIF image.',
  notGifDetail: 'A GIF file starts with the letters GIF87a or GIF89a.',
  damaged: 'This GIF is damaged or incomplete, so it cannot be read.',
  noFrames: 'This GIF has no pictures in it.',
  tooLarge: (width: number, height: number) =>
    `This GIF is ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels, more than this tool can hold in memory.`,
  pixelLimit: (megapixels: string) => `The limit is about ${megapixels} megapixels per frame.`,
  badFrameData: (frame: number) => `Frame ${frame} of this GIF is damaged and cannot be decoded.`,
});
