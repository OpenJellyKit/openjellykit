import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/image-overlay', {
  chooseBase: 'Choose the base picture',
  baseHint: 'The result has this picture’s size',

  topTitle: 'Top picture',
  topHint: 'Laid over the base picture: a logo, a texture, a light leak, a second photo.',
  chooseTop: 'Choose the top picture',
  topReady: (name: string, width: number, height: number) => `${name}, ${width} × ${height} px`,
  removeTop: 'Remove top picture',
  noTopYet: 'Choose the top picture above to lay it over this one.',

  position: 'Position',
  topLeft: 'Top left',
  top: 'Top',
  topRight: 'Top right',
  left: 'Left',
  center: 'Centre',
  right: 'Right',
  bottomLeft: 'Bottom left',
  bottom: 'Bottom',
  bottomRight: 'Bottom right',
  offsetX: 'Move right',
  offsetXHelp: 'A share of the base picture’s width. Below zero moves it left.',
  offsetY: 'Move down',
  offsetYHelp: 'A share of the base picture’s height. Below zero moves it up.',
  scale: 'Width',
  scaleHelp: 'The top picture’s width as a share of the base picture’s width.',
  rotation: 'Rotation',
  degrees: '°',
  opacity: 'Opacity',
  percent: '%',

  blend: 'Blend mode',
  normal: 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  darken: 'Darken',
  lighten: 'Lighten',
  colorDodge: 'Color dodge',
  colorBurn: 'Color burn',
  hardLight: 'Hard light',
  softLight: 'Soft light',
  difference: 'Difference',
  exclusion: 'Exclusion',
  hue: 'Hue',
  saturation: 'Saturation',
  color: 'Color',
  luminosity: 'Luminosity',

  explainNormal: 'Normal: the top picture covers what is under it.',
  explainMultiply:
    'Multiply: darkens. White in the top picture disappears and every other color darkens the base, like two slides stacked in a projector.',
  explainScreen:
    'Screen: lightens. Black in the top picture disappears and every other color lightens the base. Good for light leaks and glows.',
  explainOverlay:
    'Overlay: raises contrast. Where the base is dark it multiplies, where it is light it screens, so the base’s shadows and highlights stay.',
  explainDarken: 'Darken: keeps whichever of the two is darker, channel by channel.',
  explainLighten: 'Lighten: keeps whichever of the two is lighter, channel by channel.',
  explainColorDodge: 'Color dodge: brightens the base strongly where the top picture is light.',
  explainColorBurn: 'Color burn: darkens the base strongly where the top picture is dark.',
  explainHardLight:
    'Hard light: like Overlay with the two pictures swapped; the top picture decides where to darken and lighten.',
  explainSoftLight: 'Soft light: a gentle version of Hard light, like a diffused spotlight.',
  explainDifference:
    'Difference: subtracts the darker from the lighter. Identical pixels turn black.',
  explainExclusion: 'Exclusion: like Difference with lower contrast.',
  explainHue: 'Hue: the top picture’s hue with the base’s saturation and brightness.',
  explainSaturation: 'Saturation: the top picture’s saturation with the base’s hue and brightness.',
  explainColor: 'Color: the top picture’s hue and saturation with the base’s brightness.',
  explainLuminosity: 'Luminosity: the top picture’s brightness with the base’s hue and saturation.',

  scaledDown: (width: number, height: number) =>
    `The result was scaled down to ${width} × ${height} pixels to stay within what this browser can draw.`,
  alt: (mode: string, opacity: string) =>
    `Preview of the top picture laid over the base picture, blend mode ${mode}, opacity ${opacity}%`,
});
