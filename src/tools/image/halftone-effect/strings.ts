import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/halftone-effect', {
  dotSize: 'Dot size',
  dotSizeHelp: 'Distance between dot centres. Larger dots give a coarser, bolder screen.',
  angle: 'Screen angle',
  ink: 'Dot colour',
  paper: 'Background colour',
  transparent: 'Transparent background',
  format: 'Save as',
  png: 'PNG',
  svg: 'SVG',
  px: 'px',
  action: 'Make halftones',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
