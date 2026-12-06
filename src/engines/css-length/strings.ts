import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/css-length', {
  notANumber: 'Every value must be a number.',
  badPrefix:
    'The variable name may contain only lowercase letters, digits and hyphens, and must start with a letter.',
  rootPositive: 'The root font size must be greater than zero.',
  ratioAboveOne: 'The ratio must be greater than 1.',
  baseAboveZero: 'The base size must be greater than zero.',
  tooManySteps: (max: number) => `A scale can have at most ${max} steps on each side.`,
  viewportOrder: 'The maximum viewport width must be larger than the minimum.',
  sizeNotNegative: 'Sizes cannot be negative.',
  viewportPositive: 'Viewport widths must be greater than zero.',
  tooLarge: (max: number) => `Values above ${max.toLocaleString('en')} are not supported.`,
});
