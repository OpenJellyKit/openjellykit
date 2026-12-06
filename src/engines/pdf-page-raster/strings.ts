import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-page-raster', {
  badResolution: (min: number, max: number) => `Choose a resolution between ${min} and ${max} DPI.`,
  badPageSize: 'A page of this PDF has no usable size.',
  badPageSizeDetail: 'Its page box is empty or broken, so it cannot be drawn.',
  badColor: (text: string) => `“${text}” is not a color in #rrggbb form.`,
  badQuality: 'Choose an image quality between 1 and 100.',
  noPages: 'There are no pages to write.',
  noDrawingSurface: 'This browser could not create a drawing surface for the page.',
  noDrawingSurfaceDetail: 'Close other tabs to free memory, or choose a lower resolution.',
  pixelsMismatch: 'A page image does not match the size it says it has.',
});
