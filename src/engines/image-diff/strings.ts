import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-diff', {
  badSize: 'Both pictures must have the same width and height, in whole pixels of at least one.',
  badData: 'The pixel data does not match the size given for it.',
  badTolerance: 'Tolerance must be a whole number from 0 to 255.',
});
