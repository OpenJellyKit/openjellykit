import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/media-container', {
  empty: 'The file is empty.',
  unsupported:
    'This file is not an MP4, MOV, M4V, 3GP, WebM, MKV, AVI or MPEG video, so its structure cannot be read.',
  noIndex:
    'This MP4 or MOV file has no index (its “moov” box), so its tracks cannot be read. The file may be cut short, or still being recorded.',
  indexTooLarge: (megabytes: number) =>
    `This file’s index is over ${megabytes} MB, more than can be read safely in a browser tab.`,
  damaged: 'The file’s structure is damaged, so it cannot be read.',
});
