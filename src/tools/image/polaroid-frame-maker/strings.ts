import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/polaroid-frame-maker', {
  choosePhoto: 'Choose a photo to frame',

  shape: 'Photo shape',
  square: 'Square',
  original: 'Keep its shape',
  shapeHelp: 'Square trims the photo evenly from the longer sides, as on classic instant film.',
  frameColor: 'Frame color',
  caption: 'Caption',
  captionPlaceholder: 'Summer at the lake',
  captionHelp: 'Written in the wide bottom edge. Leave it empty for none.',
  captionFont: 'Caption style',
  handwriting: 'Handwritten look',
  plain: 'Plain',
  captionFontHelp:
    'Handwritten look uses a script-style font already on your device; where there is none, your browser picks its own.',
  captionColor: 'Caption color',
  tilt: 'Tilt',
  degrees: '°',
  shadow: 'Shadow',
  backdrop: 'Around the frame',
  transparent: 'Transparent',
  color: 'Color',
  backdropHelp: 'Shows around a tilted frame and under its shadow. JPEG has no transparency.',
  backdropColor: 'Background color',

  scaledDown: (width: number, height: number) =>
    `The result was scaled down to ${width} × ${height} pixels to stay within what this browser can draw.`,
  alt: 'Preview of the photo in an instant-film style frame',
  altCaption: (caption: string) =>
    `Preview of the photo in an instant-film style frame, captioned “${caption}”`,
});
