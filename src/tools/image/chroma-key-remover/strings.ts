import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/chroma-key-remover', {
  screen: 'Screen',
  green: 'Green',
  blue: 'Blue',
  custom: 'Other colour',
  keyColor: 'Key colour',
  keyColorHelp: 'Pick the screen colour from a well-lit part of the background.',
  tolerance: 'Tolerance',
  toleranceHelp: 'How far from the screen colour a pixel may be and still be removed.',
  softness: 'Edge softness',
  softnessHelp: 'Pixels just beyond the tolerance become partly transparent, for smoother hair.',
  spill: 'Spill suppression',
  spillHelp: 'Takes the screen’s tint out of the edges and reflections that stay.',
  action: 'Remove screen',
  dropImagesHere: 'Drop images here',
  decoding: 'Opening the image',
  keying: 'Removing the screen',
  encoding: 'Saving as PNG',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is kept`,
  nothingRemoved: (color: string) =>
    `No part of the picture was close enough to ${color} to be removed, so it would come back unchanged.`,
  nothingRemovedDetail: 'Check the screen colour, or raise the tolerance.',
});
