import { defineStrings } from '@/lib/strings';

export const s = defineStrings('lib/files', {
  badDataUrl: 'That is not a valid data URL.',
  damagedDataUrl: 'That data URL is damaged.',
  imageUnreadable: 'This browser could not read that image.',
  imageUnreadableDetail: 'The file may be damaged or in a format the browser does not support.',
  noDrawingSurface: 'This browser could not create a drawing surface.',
  encodeFailed: 'The image could not be encoded.',
  formatUnsupported: (format: string) => `This browser cannot save ${format} images.`,
  canvasTooLarge: 'That size is larger than a browser can draw.',
  canvasLimit: (side: number) => `The limit is ${side} pixels on a side.`,
  canvasAltered:
    "This browser's fingerprinting protection is changing the picture's pixels, so nothing was saved.",
  canvasAlteredDetail:
    'Allow this site to extract canvas data, then try again. In Firefox and browsers built on it (Tor Browser, Mullvad Browser, LibreWolf), open Page Info with Ctrl+I (Cmd+I on a Mac), choose Permissions and set "Extract Canvas Data" to Allow.',
});
