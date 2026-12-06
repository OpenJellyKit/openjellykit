import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/rounded-corners', {
  unit: 'Measure radius in',
  percent: 'Percent',
  pixels: 'Pixels',
  radius: 'Corner radius',
  percentHelp: 'Share of the shorter side. 50% makes a circle or a pill shape.',
  pixelsHelp: 'The same radius on every image, capped at half the shorter side.',
  px: 'px',
  format: 'Save as',
  webp: 'WebP',
  formatHelp: 'Both keep the corners transparent. WebP files are smaller but re-compressed.',
  roundCorners: 'Round corners',
  dropImagesHere: 'Drop images here',
  decoding: 'Opening the image',
  encoding: 'Saving',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is kept`,
  badRadius: 'The radius must be a number within the range of the control.',
});
