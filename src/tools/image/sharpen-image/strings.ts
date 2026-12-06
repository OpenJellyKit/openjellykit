import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/sharpen-image', {
  amount: 'Amount',
  radius: 'Radius',
  threshold: 'Threshold',
  thresholdHelp: 'Differences up to this are left alone, keeping smooth areas clean.',
  action: 'Sharpen images',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
