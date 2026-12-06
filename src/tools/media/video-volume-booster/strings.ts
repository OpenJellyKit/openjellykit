import { formatBytes } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('media/video-volume-booster', {
  gain: 'Volume change',
  decibels: 'dB',
  gainHelp: 'Above 0 makes the sound louder, below 0 quieter. +6 dB is about twice the amplitude.',
  guard: 'Stop before clipping',
  guardHelp:
    'Limits a boost to what fits without distorting the loudest moment (it stops 1 dB below full scale).',
  dropTitle: 'Drop a video here',
  dropHint: 'The picture is copied untouched; only the sound is re-encoded. Nothing is uploaded.',
  // In the saved file's name.
  louderSuffix: 'louder',
  quieterSuffix: 'quieter',
  chooseAnother: 'Choose another video',
  opening: 'Reading the video',
  settings: 'Volume',
  save: 'Change volume',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode',
  working: 'Re-encoding the sound and copying the picture',
  workingAll: 'Re-encoding the sound and the picture',
  result: 'Your video',
  download: 'Download video',
  play: 'Play',
  pause: 'Pause',
  resultAlt: 'The video with its new volume',
  done: (bytes: number, applied: string) => `Ready: ${formatBytes(bytes)}. ${applied}`,
  nothingToDo: 'At 0 dB nothing would change: choose a louder or quieter setting.',
  facts: (length: string, width: number, height: number) =>
    `${length} · ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')}`,
  db: (value: string) => `${value} dB`,
  // Readout before saving
  change: 'Volume change',
  length: 'Length',
  estimate: 'Estimated size',
  pictureCopied: 'The picture is copied untouched: not a single frame is re-encoded.',
  pictureReencoded:
    'The picture of this file cannot be copied as it is, so it is re-encoded too, which loses a little detail.',
  soundAac: 'The sound is decoded, its level changed, and encoded again as AAC.',
  soundOpus:
    'This browser has no AAC encoder, so the new sound is saved as Opus inside the MP4. Current browsers play it; some older players and editors do not.',
  soundWebm: 'This browser cannot write MP4 here, so the video is saved as WebM with Opus sound.',
  guardOn:
    'If the full boost would clip the loudest moment, it stops just short of that, and you are told how much was applied.',
  guardOff:
    'Stop before clipping is off: any moment pushed past full scale is cut flat, which sounds harsh. You are told how many samples clipped.',
  quieter: 'Making the sound quieter never clips.',
  slow: 'This browser reads this file by playing it, which is slower.',
  // After saving
  applied: (db: string) => `Applied ${db} dB to the sound.`,
  limited: (applied: string, asked: string) =>
    `Applied ${applied} dB instead of ${asked} dB: any more would have clipped the loudest moment.`,
  noRoom: (peak: string) =>
    `The sound already peaks at ${peak} dB, so it could not be made louder without clipping. Turn off “Stop before clipping” to boost it anyway.`,
  clipped: (count: number, db: string) =>
    plural(count, {
      one: `Applied ${db} dB. 1 sample was pushed past full scale and clipped.`,
      other: `Applied ${db} dB. ${count.toLocaleString('en-US')} samples were pushed past full scale and clipped.`,
    }),
  silent: (db: string) => `Applied ${db} dB, but the sound in this video is silent.`,
});
