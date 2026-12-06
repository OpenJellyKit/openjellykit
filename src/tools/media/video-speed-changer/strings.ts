import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/video-speed-changer', {
  speed: 'Speed',
  times: '×',
  speedHelp: 'Below 1 slows the video down; above 1 speeds it up.',
  sound: 'Sound',
  keepPitch: 'Keep the pitch',
  changePitch: 'Pitch follows speed',
  dropSound: 'Remove the sound',
  soundHelp:
    'Keep the pitch stretches the sound so voices sound natural. Pitch follows speed plays it like a tape: higher when faster, deeper when slower.',
  dropTitle: 'Drop a video here',
  dropHint: 'Re-encoded with this browser’s own video encoder; nothing is uploaded',
  chooseAnother: 'Choose another video',
  opening: 'Reading the video',
  settings: 'Speed',
  save: 'Change speed',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode',
  reencoding: 'Re-encoding the video at its new speed',
  reencodingSlow: 'Re-encoding the video at its new speed while it plays (slower)',
  result: 'Your video',
  download: 'Download video',
  play: 'Play',
  pause: 'Pause',
  resultAlt: 'The video at its new speed',
  done: (length: string, bytes: number) => `Ready: ${length} long, ${formatBytes(bytes)}.`,
  nothingToDo: 'At 1× nothing would change: choose a faster or slower speed.',
  facts: (length: string, width: number, height: number) =>
    `${length} · ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')}`,
  // Readout
  newLength: 'New length',
  oldLength: (length: string) => `Was ${length}`,
  factor: 'Speed',
  factorValue: (speed: string) => `${speed}×`,
  estimate: 'Estimated size',
  reencoded:
    'The picture is re-encoded with this browser’s video encoder, which loses a little detail.',
  slower:
    'Slowed down, each frame is shown for longer: the motion is smooth only if the video was filmed at a high frame rate.',
  capped:
    'Sped up this much, the video would pass 60 frames a second, so some frames are left out.',
  soundStretched: 'The sound is stretched in time with its pitch kept.',
  soundTape: 'The sound plays faster or slower with its pitch, like a tape.',
  soundRemoved: 'The sound is removed.',
  noSound: 'This video has no sound.',
  soundDropped:
    'This browser cannot encode sound for this file, so the video will be silent. Chrome and Edge can keep it.',
  notMp4: 'This file is not MP4 or MOV, so this browser reads it by playing it, which is slower.',
  webm: 'This browser cannot write MP4 here, so the video is saved as WebM.',
});
