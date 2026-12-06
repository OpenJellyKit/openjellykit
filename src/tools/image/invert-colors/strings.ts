import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/invert-colors', {
  invertAlpha: 'Invert transparency too',
  invertAlphaHelp: 'Transparent areas become solid and solid areas transparent.',
  action: 'Invert images',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
