import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/remove-solid-background', {
  remove: 'Remove',
  fromEdges: 'Connected to the edges',
  everywhere: 'Everywhere',
  removeHelp:
    'Everywhere also clears matching areas enclosed by the subject, such as the inside of letters.',
  background: 'Background colour',
  detect: 'Find from the edges',
  choose: 'Choose',
  color: 'Colour to remove',
  tolerance: 'Tolerance',
  toleranceHelp: 'How different from the colour a pixel may be and still be removed.',
  softness: 'Soft edge',
  softnessHelp: 'Pixels a little beyond the tolerance become partly transparent.',
  action: 'Remove background',
  dropImagesHere: 'Drop images here',
  decoding: 'Opening the image',
  keying: 'Removing the background',
  encoding: 'Saving as PNG',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is kept`,
  nothingRemoved: (color: string) =>
    `No pixels were close enough to ${color} to be removed, so the picture would come back unchanged.`,
  nothingRemovedDetail: 'Raise the tolerance, or choose the background colour yourself.',
});
