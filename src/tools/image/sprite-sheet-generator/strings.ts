import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/sprite-sheet-generator', {
  layout: 'Layout',
  layoutPacked: 'Packed (smallest sheet)',
  layoutRow: 'One row',
  layoutColumn: 'One column',
  layoutGrid: 'Grid of equal cells',
  layoutHelp: 'Packed rearranges images to save space; the other layouts keep the order you set.',
  padding: 'Padding',
  paddingHelp: 'Empty pixels around every image, so neighbours never bleed in when scaled.',
  px: 'px',
  powerOfTwo: 'Power-of-two sheet size',
  powerOfTwoHelp: 'Rounds the sheet up to 64, 128, 256… pixels a side, as some game engines need.',
  prefix: 'Class prefix',
  prefixHelp: 'Starts every CSS class and names the files, e.g. icons → icons.png, .icons-home.',
  action: 'Build sprite sheet',
  dropTitle: 'Drop icons or animation frames here',
  dropHint: 'PNG, JPEG, WebP, GIF or SVG. Order them by dragging for row, column and grid layouts.',
  decoding: (done: number, total: number) => `Reading image ${done} of ${total}`,
  drawing: 'Drawing the sheet',
  tooLarge: (width: number, height: number, max: number) =>
    `The sprites need a ${width} × ${height} sheet, larger than the ${max} × ${max} pixels every browser can draw. Use fewer or smaller images, or less padding.`,
  tooManyPixels: (max: number) =>
    `These images hold more pixels than fit on one ${max} × ${max} sheet. Use fewer or smaller images.`,
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  badPadding: (max: number) => `Padding must be a whole number of pixels from 0 to ${max}.`,
});
