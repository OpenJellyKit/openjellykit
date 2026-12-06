import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/ad-metrics', {
  notANumber: 'Every figure must be a number.',
  tooLarge: 'Those figures are too large to calculate.',
  cannotDivide: 'That figure cannot be zero, because the calculation divides by it.',
});
