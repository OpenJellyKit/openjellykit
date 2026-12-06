import { formatBytes } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('media/video-looper', {
  mode: 'Loop',
  repeat: 'Repeat',
  boomerang: 'Boomerang',
  modeHelp:
    'Repeat plays the clip again from the start. Boomerang plays it forwards, then backwards.',
  plays: 'Times played',
  playsHelp: 'How many times the clip plays, one after another, in the saved video.',
  bounces: 'Times there and back',
  bouncesHelp: 'Each time plays the clip forwards and then backwards.',
  start: 'Start',
  end: 'End',
  endPlaceholder: 'End of video',
  timeHelp: 'The part of the video to loop. For example 5, 0:05 or 1:02.5.',
  cut: 'Cut',
  fast: 'Fast, at a keyframe',
  exact: 'Exact, re-encoded',
  cutHelp:
    'Fast copies the frames untouched but starts at the keyframe at or before your start. Exact starts on the frame you chose and re-encodes the picture.',
  // In the saved file's name.
  loopSuffix: 'loop',
  boomerangSuffix: 'boomerang',
  dropTitle: 'Drop a video here',
  dropHint:
    'A fast-cut repeat of an MP4 or MOV is copied without re-encoding; a boomerang is re-encoded. Nothing is uploaded.',
  chooseAnother: 'Choose another video',
  opening: 'Reading the video',
  settings: 'Loop',
  save: 'Make loop',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode',
  copying: 'Copying the clip',
  reencoding: 'Re-encoding the video',
  reencodingSlow: 'Re-encoding the video while it plays',
  boomeranging: 'Making the boomerang: forwards, then backwards',
  result: 'Your loop',
  download: 'Download video',
  play: 'Play',
  pause: 'Pause',
  resultAlt: 'The looped video',
  facts: (length: string, width: number, height: number) =>
    `${length} · ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')}`,
  done: (length: string, bytes: number) => `Ready: ${length}, ${formatBytes(bytes)}.`,
  // Readout before saving
  newLength: 'New length',
  clipLength: (length: string) => `The clip is ${length}`,
  played: 'Played',
  times: (count: number) =>
    plural(count, { one: 'once', other: `${count.toLocaleString('en-US')} times` }),
  thereAndBack: (count: number) =>
    plural(count, {
      one: 'there and back once',
      other: `there and back ${count.toLocaleString('en-US')} times`,
    }),
  estimate: 'Estimated size',
  startMoved: (keyframe: string) =>
    `A fast cut can only start on a keyframe, so the loop starts at ${keyframe}. Choose Exact to start on the frame you chose.`,
  lossless:
    'Lossless: the frames and the sound are copied, not re-encoded. At every repeat the sound starts within half a sound packet (about 11 ms) of its picture.',
  reencoded: 'The picture is re-encoded once and the same frames are written for every repeat.',
  boomerangPicture:
    'The picture is decoded and re-encoded. Going back, the last and first frames are not shown twice, so the loop has no stall.',
  boomerangScaled: 'Large pictures are made 1280 pixels on the long side to fit in memory.',
  soundCopied: 'The sound is copied as it is.',
  soundReencoded: 'The sound is re-encoded.',
  soundReversed: 'The sound plays backwards with the picture.',
  soundDropped:
    'This browser cannot encode sound here, so the result is silent. The picture is unaffected.',
  noSound: 'This video has no sound.',
  notMp4: 'This file is not MP4 or MOV, so it is re-encoded even for a fast cut.',
  webm: 'This browser cannot write MP4 here, so the video is saved as WebM.',
  slow: 'This browser reads this file by playing it, which takes as long as the video.',
  boomerangNeedsCodecs:
    'This browser cannot make a boomerang: playing a video backwards needs WebCodecs to decode and encode it.',
  repeatStillWorks:
    'Repeating still works here: choose Repeat with a fast cut, on an MP4 or MOV file.',
});
