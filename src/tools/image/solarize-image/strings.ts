import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/solarize-image', {
  threshold: 'Threshold',
  thresholdHelp: 'Values above this are inverted. Lower reverses more of the picture.',
  action: 'Solarize images',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
