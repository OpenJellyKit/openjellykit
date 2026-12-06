import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/border-radius-generator', {
  px: 'px',
  unit: 'Unit',
  pixels: 'Pixels',
  percent: 'Percent',
  unitHelp:
    'Percentages are of the box’s width for horizontal radii and its height for vertical ones.',
  elliptical: 'Elliptical corners',
  ellipticalHelp: 'Give each corner a separate vertical radius.',
  topLeft: 'Top left',
  topRight: 'Top right',
  bottomRight: 'Bottom right',
  bottomLeft: 'Bottom left',
  topLeftV: 'Top left, vertical',
  topRightV: 'Top right, vertical',
  bottomRightV: 'Bottom right, vertical',
  bottomLeftV: 'Bottom left, vertical',
  width: 'Preview width',
  height: 'Preview height',
  fill: 'Box color',
  page: 'Page color',
  longhand: 'Longhand',
  alt: (value: string) => `A box with border-radius ${value}`,
});
