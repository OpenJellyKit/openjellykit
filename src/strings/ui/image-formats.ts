import { defineStrings } from '@/lib/strings';

/** The words of the image format area, src/ui/image-formats/. */
export const s = defineStrings('ui/image-formats', {
  formatName: (type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif') =>
    type === 'image/jpeg'
      ? 'JPEG'
      : type === 'image/png'
        ? 'PNG'
        : type === 'image/webp'
          ? 'WebP'
          : 'AVIF',
  both: (first: string, second: string) => `${first} and ${second}`,
  notOffered: (formats: string, count: number) =>
    count === 1
      ? `This browser cannot save ${formats} images, so that format is not offered here.`
      : `This browser cannot save ${formats} images, so those formats are not offered here.`,
  replaced: (asked: string, used: string) =>
    `This browser cannot save ${asked} images, so ${used} is selected instead.`,
});
