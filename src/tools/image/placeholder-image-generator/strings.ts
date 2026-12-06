import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/placeholder-image-generator', {
  width: 'Width',
  px: 'px',
  height: 'Height',
  background: 'Background color',
  textColor: 'Text color',
  label: 'Label',
  labelHelp: 'Leave empty to show the size, such as 1200 × 630.',
  labelPlaceholder: 'Width × height',
  textSize: 'Text size',
  border: 'Outline',
  borderHelp: 'A one-pixel edge in the text color, so a pale placeholder shows on a white page.',
  downloadSvg: 'Download SVG',
  svgMarkup: 'SVG markup',
  dimensions: (width: number, height: number) => `${width} × ${height}`,
  alt: (label: string, width: number, height: number) =>
    `Placeholder image, ${width} by ${height} pixels, reading “${label}”`,
  badSize: (max: number) => `Width and height must be whole numbers of pixels from 1 to ${max}.`,
});
