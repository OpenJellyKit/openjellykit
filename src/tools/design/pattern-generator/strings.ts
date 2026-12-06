import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/pattern-generator', {
  pattern: 'Pattern',
  dots: 'Dots',
  grid: 'Grid',
  waves: 'Waves',
  stripes: 'Stripes',
  checks: 'Checks',
  zigzag: 'Zigzag',
  tileSize: 'Tile size',
  px: 'px',
  weight: 'Thickness',
  weightHelp: 'How much of each tile the dots, lines or waves take up.',
  direction: 'Direction',
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  diagonalUp: 'Diagonal, rising',
  diagonalDown: 'Diagonal, falling',
  stagger: 'Offset every other dot',
  foreground: 'Pattern color',
  background: 'Background color',
  transparent: 'Transparent background',
  repeat: 'Tiles across',
  repeatHelp: 'Set to 1 to save a single seamless tile.',
  downloadSvg: 'Download SVG',
  tileSvg: 'One tile as SVG',
  describe: (pattern: string, count: number, foreground: string, background: string) =>
    `${pattern} pattern in ${foreground} on ${background}, ${count} by ${count} tiles`,
  clear: 'a transparent background',
});
