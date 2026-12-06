import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-to-images', {
  savePagesAs: 'Save pages as',
  resolution: 'Resolution',
  n72DpiSmallScreenSize: '72 DPI (small, screen size)',
  n144DpiSharpOnScreens: '144 DPI (sharp on screens)',
  n300DpiPrint: '300 DPI (print)',
  jpgQuality: 'JPG quality',
  convertToImages: 'Convert to images',
  dropAPdfHere: 'Drop a PDF here',
  loadingPdfEngine: 'Loading PDF engine',
  pageOf: (number: number, numPages: number) => `Page ${number} of ${numPages}`,
  pagesSaved: (count: number, format: string) =>
    count === 1 ? `1 page saved as a ${format} image` : `${count} pages saved as ${format} images`,
  thisBrowserCouldNot: 'This browser could not create a drawing surface.',
  thisPageIsToo: 'This page is too large to render at that resolution.',
  itWouldBePixels: (width: number, height: number) =>
    `It would be ${width} × ${height} pixels. Choose a lower DPI.`,
});
