import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-text-layer', {
  tooManyTiles: (count: string) =>
    `Tiling would draw about ${count} copies, which is more than this tool draws at once.`,
  tooManyTilesDetail: 'Make the stamp larger or the gap wider.',
  nothingToTile: 'There is nothing to tile: the stamp has no size.',
});
