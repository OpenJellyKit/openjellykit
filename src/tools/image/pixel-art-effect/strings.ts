import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/pixel-art-effect', {
  block: 'Block size',
  colors: 'Palette',
  allColors: 'All colours',
  count: (n: number) => `${n} colours`,
  action: 'Pixelate images',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
