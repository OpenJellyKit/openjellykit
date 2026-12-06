import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-rotator', {
  turn: 'Turn',
  noTurn: 'None',
  right: '90° right',
  upsideDown: '180°',
  left: '90° left',
  straighten: 'Straighten',
  straightenHelp: 'Fine angle in tenths of a degree. Positive turns clockwise.',
  degrees: '°',
  corners: 'Corners',
  crop: 'Crop',
  fill: 'Fill',
  cornersHelp:
    'Crop keeps the largest upright picture with no empty corners; Fill keeps everything on a coloured background.',
  background: 'Background',
  flipH: 'Mirror left to right',
  flipV: 'Mirror top to bottom',
  chooseAnImage: 'Choose an image to rotate',
  alt: (angle: string) => `Preview of your image rotated by ${angle}° clockwise`,
});
