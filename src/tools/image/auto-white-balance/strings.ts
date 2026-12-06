import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/auto-white-balance', {
  method: 'Method',
  grayWorld: 'Grey world',
  whitePatch: 'Brightest areas',
  neutral: 'Neutral colour',
  methodHelp:
    'Grey world suits busy, colourful scenes; brightest areas suits photos with a white or grey highlight.',
  neutralColor: 'Colour that should be neutral',
  neutralHelp:
    'The colour of something in the photo that should be grey or white, such as a wall, paper or a grey card.',
  strength: 'Strength',
  action: 'Fix white balance',
  dropImagesHere: 'Drop photos here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
