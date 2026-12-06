import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/sepia-filter', {
  intensity: 'Intensity',
  action: 'Apply sepia',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
