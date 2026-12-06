import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/mute-video', {
  action: 'Remove sound',
  dropTitle: 'Drop videos here',
  dropHint:
    'MP4 and MOV keep their picture untouched; other videos your browser plays are re-encoded',
  reading: 'Reading the video',
  checking: 'Checking what this browser can encode',
  copying: 'Copying the picture',
  reencoding: 'Re-encoding the picture',
  reencodingSlow: 'Re-encoding the picture while it plays (slower)',
  noSound: 'This video has no sound to remove.',
  noSoundDetail: 'It is already silent, so there is nothing to change.',
  withSound: (length: string) => `${length}, with sound`,
  silent: (length: string) => `${length}, no sound`,
});
