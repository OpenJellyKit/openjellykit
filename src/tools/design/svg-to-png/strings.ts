import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/svg-to-png', {
  action: 'Convert',
  dropTitle: 'Drop SVG files here',
  dropHint: 'Or choose them. Each is drawn on this device and never uploaded.',

  size: 'Size',
  byScale: 'Scale',
  byWidth: 'Width',
  byHeight: 'Height',
  scale: 'Scale factor',
  scaleHelp: 'Times the SVG’s own size. 2 suits high-density screens.',
  width: 'Width',
  height: 'Height',
  px: 'px',
  keepsProportions: 'The other side follows the drawing’s proportions.',
  format: 'Save as',
  png: 'PNG',
  jpeg: 'JPEG',
  webp: 'WebP',
  quality: 'Quality',
  background: 'Background',
  transparent: 'Transparent',
  white: 'White',
  custom: 'Color',
  backgroundHelp: 'JPEG has no transparency, so a transparent background is saved as white.',
  color: 'Background color',

  reading: 'Reading the SVG…',
  drawing: (width: number, height: number) =>
    `Drawing at ${formatNumber(width, 0)} × ${formatNumber(height, 0)} px…`,
  encoding: 'Encoding…',
  dimensions: (width: string, height: string) => `${width} × ${height} px`,

  notSvg: (name: string) => `This file starts with <${name}>, not <svg>.`,
  tooLarge: (width: number, height: number) =>
    `${formatNumber(width, 0)} × ${formatNumber(height, 0)} px is too large to draw.`,
  tooLargeDetail: (side: number, megapixels: number) =>
    `Keep each side to ${formatNumber(side, 0)} px and the whole image to ${formatNumber(megapixels, 1)} megapixels, which every browser, including Safari on iPhone, can draw. Choose a smaller scale or size.`,
  cannotDraw: 'This browser could not draw the SVG.',
  cannotDrawDetail:
    'It may be damaged or use a feature the browser does not support. Check it with the SVG Inspector.',
  tainted:
    'This browser will not export a drawing that contains embedded HTML (foreignObject). Remove it, or try another browser.',
});
