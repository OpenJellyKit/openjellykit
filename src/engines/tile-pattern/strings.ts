import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/tile-pattern', {
  badSize: (min: number, max: number) =>
    `The tile size must be a number of pixels from ${min} to ${max}.`,
  badColor: (value: string) => `“${value}” is not a color in #rrggbb form.`,
  notInCss: 'Waves cannot be drawn with CSS gradients. Choose another pattern.',
  badRepeat: (max: number) => `The number of tiles across must be a whole number from 1 to ${max}.`,
});
