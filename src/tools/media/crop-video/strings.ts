import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const px = (value: number) => value.toLocaleString('en-US');

export const s = defineStrings('media/crop-video', {
  ratio: 'Shape',
  free: 'Free',
  r16x9: '16:9',
  r9x16: '9:16',
  r1x1: '1:1',
  r4x5: '4:5',
  r4x3: '4:3',
  ratioHelp:
    'A shape sets the largest centred rectangle of it; then move it or change its size below. Free lets you set any width and height.',
  x: 'Left',
  y: 'Top',
  width: 'Width',
  height: 'Height',
  pixels: 'px',
  rectHelp:
    'In pixels of the video as it is shown. Sides are kept even, as video encoders require.',
  dropTitle: 'Drop a video here',
  dropHint: 'Re-encoded with this browser’s own video encoder; nothing is uploaded',
  chooseAnother: 'Choose another video',
  opening: 'Reading the video',
  preview: 'Preview',
  previewAlt: (width: number, height: number, x: number, y: number) =>
    `The video, with a ${px(width)} × ${px(height)} crop rectangle at ${px(x)}, ${px(y)}`,
  previewAt: 'Preview at',
  seconds: 's',
  noPreview: 'This browser cannot show this video, but it can still crop it.',
  noPreviewDetail: 'Set the rectangle with the numbers; the result shows what was kept.',
  crop: 'Crop',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  moveUp: 'Move up',
  moveDown: 'Move down',
  centre: 'Centre',
  save: 'Crop video',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode',
  reencoding: 'Cropping the video',
  reencodingSlow: 'Cropping the video while it plays (slower)',
  result: 'Your video',
  download: 'Download video',
  play: 'Play',
  pause: 'Pause',
  resultAlt: 'The cropped video',
  done: (width: number, height: number, bytes: number) =>
    `Done: ${px(width)} × ${px(height)}, ${formatBytes(bytes)}.`,
  facts: (length: string, width: number, height: number) =>
    `${length} · ${px(width)} × ${px(height)}`,
  nothingToDo: 'The rectangle covers the whole picture: make it smaller to crop.',
  noRect: 'Type a width and a height for the rectangle, or choose a shape.',
  // Readout
  outputSize: 'New size',
  sizeValue: (width: number, height: number) => `${px(width)} × ${px(height)}`,
  kept: (percent: number) => `${percent}% of the picture kept`,
  estimate: 'Estimated size',
  reencoded:
    'The picture is re-encoded at a bit rate suited to the smaller picture, which loses a little detail.',
  soundCopied: 'The sound is copied untouched.',
  soundReencoded: 'The sound is re-encoded.',
  noSound: 'This video has no sound.',
  soundDropped:
    'This browser cannot encode the sound for this file, so the video will be silent. Chrome and Edge can keep it.',
  notMp4: 'This file is not MP4 or MOV, so this browser reads it by playing it, which is slower.',
  webm: 'This browser cannot write MP4 here, so the video is saved as WebM.',
});
