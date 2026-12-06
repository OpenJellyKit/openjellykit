import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/descriptive-stats', {
  notANumber: (token: string, position: number) =>
    `“${token}” (value ${position}) is not a number.`,
  notANumberDetail:
    'Separate values with spaces, commas, semicolons or new lines, and use a point for decimals.',
  tooMany: (limit: string) => `This takes up to ${limit} values at a time.`,
  notFinite: (token: string) => `“${token}” is too large to work with.`,
  percentileRange: 'The percentile must be between 0 and 100.',
});
