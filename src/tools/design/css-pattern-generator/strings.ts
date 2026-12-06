import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/css-pattern-generator', {
  pattern: 'Pattern',
  dots: 'Dots',
  stripes: 'Stripes',
  checks: 'Checks',
  grid: 'Grid',
  zigzag: 'Zigzag',
  tileSize: 'Tile size',
  px: 'px',
  weight: 'Thickness',
  weightHelp: 'How much of each tile the dots, stripes or lines take up.',
  direction: 'Direction',
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  diagonalUp: 'Diagonal, rising',
  diagonalDown: 'Diagonal, falling',
  stagger: 'Offset every other dot',
  foreground: 'Pattern color',
  background: 'Background color',
  transparent: 'Transparent background',
  css: 'CSS',
  imageValue: 'Background image only',
  describe: (pattern: string, size: number, foreground: string, background: string) =>
    `${pattern} pattern in ${foreground} on ${background}, repeating every ${size} pixels`,
  clear: 'a transparent background',
});
