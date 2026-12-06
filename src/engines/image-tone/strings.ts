import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-tone', {
  noVisiblePixels:
    'This picture has no visible pixels: every one is fully transparent, so there is no tone to measure.',
  badColor: (color: string) => `“${color}” is not a colour this tool understands. Use #rrggbb.`,
  neutralTooDark:
    'That reference colour is black or almost black in at least one channel, so it cannot show which way the colours lean. Choose a lighter grey or white.',
  badLutLength: (length: number) => `A tone table needs 256 entries, not ${length}.`,
});
