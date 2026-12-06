import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const px = (value: number) => value.toLocaleString('en-US');

export const s = defineStrings('media/compress-video', {
  mode: 'Compression',
  smaller: 'Smaller',
  balanced: 'Balanced',
  better: 'Better quality',
  target: 'Target size',
  modeHelp:
    'Smaller saves the most space; Better quality keeps more detail; Target size aims at a file size you choose.',
  targetMb: 'Target size',
  megabytes: 'MB',
  targetHelp:
    'For example 8 for a chat app’s limit. The result lands close to it, usually just under.',
  maxSide: 'Largest size',
  keepSize: 'Keep',
  side1080: '1080p',
  side720: '720p',
  side480: '480p',
  side360: '360p',
  maxSideHelp:
    'Scales down a video larger than this (it sets the shorter side); a smaller one keeps its size.',
  maxRate: 'Frame rate',
  keepRate: 'Keep',
  rate30: '30 fps',
  rate24: '24 fps',
  rate15: '15 fps',
  maxRateHelp:
    'Leaves out frames to reach this rate; a video already at or below it keeps every frame.',
  dropTitle: 'Drop a video here',
  dropHint: 'Re-encoded with this browser’s own video encoder; nothing is uploaded',
  chooseAnother: 'Choose another video',
  opening: 'Reading the video',
  settings: 'Compression',
  save: 'Compress',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode',
  reencoding: 'Compressing',
  reencodingSlow: 'Compressing while the video plays (slower)',
  result: 'Your video',
  download: 'Download compressed video',
  downloadOriginal: 'Download the original',
  downloadAnyway: 'Download the larger file anyway',
  play: 'Play',
  pause: 'Pause',
  resultAlt: 'The compressed video',
  done: (bytes: number, original: number, percent: number) =>
    `Done: ${formatBytes(bytes)}, down from ${formatBytes(original)} (${percent}% smaller).`,
  larger: (bytes: number, original: number) =>
    `The compressed file came out larger than the original (${formatBytes(bytes)} against ${formatBytes(original)}). The original is already compressed tightly; keep it instead.`,
  facts: (size: string, length: string, width: number, height: number) =>
    `${size} · ${length} · ${px(width)} × ${px(height)}`,
  // Readout
  estimate: 'Estimated size',
  ofOriginal: (percent: number) => `About ${percent}% of the original`,
  original: 'Original',
  picture: 'Picture',
  pictureValue: (width: number, height: number) => `${px(width)} × ${px(height)}`,
  rateHint: (fps: string) => `${fps} fps`,
  sourceRate: 'Frames kept as filmed',
  bitrate: 'Video bit rate',
  bitrateValue: (kbps: number) => `${px(kbps)} kb/s`,
  qualitySmaller:
    'Smaller: a low bit rate for the picture. Fine for phones and chats; fine detail and fast motion soften.',
  qualityBalanced:
    'Balanced: a moderate bit rate for the picture. Most people will not notice a difference on a phone or laptop.',
  qualityBetter: 'Better quality: a generous bit rate, with a smaller saving.',
  qualityTarget:
    'The picture gets whatever the size leaves after the sound. The smaller the target for a long video, the lower the quality.',
  reencoded: 'The picture is re-encoded, which always loses some detail.',
  poor: 'At this size the picture will look blocky. Choose a larger target, a smaller picture or a lower frame rate.',
  targetNotSmaller:
    'This target is not smaller than the file you have; the original is fine as it is.',
  estimateNotSmaller:
    'This setting is unlikely to make the file smaller: the original is already compressed tightly. Try Smaller, or a smaller picture.',
  soundCopied: 'The sound is copied untouched.',
  soundReencoded: 'The sound is re-encoded.',
  noSound: 'This video has no sound.',
  soundDropped:
    'This browser cannot encode the sound for this file, so the video will be silent. Chrome and Edge can keep it.',
  notMp4: 'This file is not MP4 or MOV, so this browser reads it by playing it, which is slower.',
  webm: 'This browser cannot write MP4 here, so the video is saved as WebM.',
});
