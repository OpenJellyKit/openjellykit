import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/posterize-image', {
  levels: 'Levels per channel',
  levelsHelp: 'Fewer levels give fewer, flatter colours.',
  action: 'Posterize images',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
