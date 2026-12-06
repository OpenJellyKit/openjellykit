import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-imposition', {
  noRoom: 'The margins and gaps leave no room for the pages.',
  noRoomDetail: 'Make the margin or the gap smaller, or choose a larger sheet.',
  badSpacing: 'Margins and gaps must be between 0 and 100 millimetres.',
});
