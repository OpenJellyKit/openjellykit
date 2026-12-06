import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/add-background-to-image', {
  chooseCutout: 'Choose a picture with a transparent background',
  cutoutHint: 'PNG, WebP, AVIF or GIF',

  fill: 'Background',
  fillColor: 'Color',
  fillGradient: 'Gradient',
  fillPhoto: 'Photo',
  fillHelp: 'What shows through the transparent parts of your picture.',
  color: 'Color',
  colorHelp: 'With a photo set to Contain, this fills the space the photo leaves.',
  from: 'First color',
  to: 'Second color',
  direction: 'Direction',
  directionDown: 'Top to bottom',
  directionRight: 'Left to right',
  directionDownRight: 'Top left to bottom right',
  directionUpRight: 'Bottom left to top right',
  directionRadial: 'From the centre outwards',
  photoFit: 'Photo fit',
  cover: 'Cover',
  contain: 'Contain',
  photoFitHelp: 'Cover fills the whole picture and trims the photo; Contain shows all of it.',
  padding: 'Padding',
  percent: '%',
  paddingHelp: 'Space added around your picture, as a share of its shorter side.',
  feather: 'Edge feathering',
  featherNone: 'Off',
  featherLight: 'Light',
  featherMedium: 'Medium',
  featherStrong: 'Strong',
  featherHelp:
    'Fades the outline of the cut-out inwards over a narrow band, wider on Strong, so a hard, jagged edge left by a background remover blends into the new background. Off keeps the edge exactly as it is.',

  photoTitle: 'Background photo',
  photoHint: 'Used when Background is set to Photo. Any photo works; it is scaled to fit.',
  choosePhoto: 'Choose a background photo',
  photoReady: (name: string, width: number, height: number) => `${name}, ${width} × ${height} px`,
  removePhoto: 'Remove photo',
  noPhotoYet: 'Choose a background photo above. Until then the color is used.',

  opaque:
    'This picture has no transparent pixels, so the new background can only show in the padding around it. Remove its background first, or choose a PNG, WebP or AVIF that has transparency.',
  scaledDown: (width: number, height: number) =>
    `The result was scaled down to ${width} × ${height} pixels to stay within what this browser can draw.`,
  altColor: 'Preview of the picture on a solid color background',
  altGradient: 'Preview of the picture on a gradient background',
  altPhoto: 'Preview of the picture on a photo background',
});
