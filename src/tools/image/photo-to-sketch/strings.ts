import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/photo-to-sketch', {
  width: 'Pencil width',
  widthHelp: 'Larger values give broader, darker strokes.',
  action: 'Make sketches',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
