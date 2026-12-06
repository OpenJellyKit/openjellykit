import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/css-triangle-generator', {
  make: 'Make',
  triangle: 'Triangle',
  tooltip: 'Tooltip arrow',
  technique: 'Technique',
  border: 'Borders',
  clipPath: 'clip-path',
  techniqueHelp:
    'Borders work on an empty element; clip-path cuts a real box, so it can take a gradient.',
  direction: 'Points',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  upLeft: 'Top left corner',
  upRight: 'Top right corner',
  downLeft: 'Bottom left corner',
  downRight: 'Bottom right corner',
  width: 'Width',
  height: 'Height',
  color: 'Color',
  side: 'Arrow side',
  top: 'Top',
  bottom: 'Bottom',
  position: 'Arrow position',
  positionHelp: 'Where the arrow sits along its side, from the start of that side.',
  arrowBase: 'Arrow width',
  arrowLength: 'Arrow length',
  radius: 'Corner radius',
  tooltipText: 'Tooltip text',
  sampleTip: 'Saved to your library',
  background: 'Background',
  px: 'px',
  altTriangle: (direction: string, width: number, height: number) =>
    `A triangle pointing ${direction}, ${width} by ${height} pixels`,
  altTooltip: (text: string, side: string) =>
    `A tooltip reading “${text}” with its arrow on the ${side} side`,
});
