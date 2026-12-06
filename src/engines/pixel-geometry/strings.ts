import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pixel-geometry', {
  notPositive: 'Sizes must be numbers greater than zero.',
  tooPrecise: 'Use at most six decimal places in a size.',
  tooLarge: 'That size is too large to work with exactly.',
});
