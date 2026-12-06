import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-flipper', {
  mirror: 'Mirror',
  horizontal: 'Left to right',
  vertical: 'Top to bottom',
  both: 'Both',
  flipImages: 'Flip images',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is kept`,
});
