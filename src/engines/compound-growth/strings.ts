import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/compound-growth', {
  notANumber: 'Every figure must be a number.',
  negative: 'Amounts, rates and periods cannot be negative.',
  badFrequency: 'Compounding and deposits must happen at least once a year.',
  tooLarge: 'Those figures are too large to calculate.',
});
