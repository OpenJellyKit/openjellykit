import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/color-quantize', {
  badCount: (min: number, max: number) => `Choose between ${min} and ${max} colors.`,
  noOpaquePixels: 'Every pixel in this picture is transparent, so there are no colors to find.',
});
