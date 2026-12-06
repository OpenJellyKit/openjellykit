import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pixel-effects', {
  tooManyDots: (count: number, max: number) =>
    `These settings would draw about ${formatNumber(count, 0)} dots, more than the ${formatNumber(max, 0)} this tool draws. Choose a larger dot size.`,
  tooManySvgDots: (count: number, max: number) =>
    `This halftone has ${formatNumber(count, 0)} dots, too many for an SVG that still opens smoothly (the most is ${formatNumber(max, 0)}). Choose a larger dot size or save as PNG.`,
  badColor: (color: string) => `“${color}” is not a colour this tool understands. Use #rrggbb.`,
});
