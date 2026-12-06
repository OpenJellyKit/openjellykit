import { defineStrings } from '@/lib/strings';

const px = (value: number) => value.toLocaleString('en-US');

export const s = defineStrings('media/resize-video', {
  size: 'Size',
  p1080: '1080p',
  p720: '720p',
  p480: '480p',
  p360: '360p',
  custom: 'Exact size',
  sizeHelp:
    'A preset sets the shorter side, so a portrait phone video at 720p becomes 720 pixels wide.',
  width: 'Width',
  height: 'Height',
  pixels: 'px',
  exactHelp: 'Leave one at 0 to set only the other.',
  keepAspect: 'Keep the shape',
  keepAspectHelp:
    'On: the video fits inside the width and height, with nothing stretched. Off: it takes exactly that size.',
  upscale: 'Allow enlarging',
  upscaleHelp:
    'Off: a video already smaller than the size is not made larger, which only blurs it.',
  action: 'Resize',
  working: 'Resizing',
  dropTitle: 'Drop videos here',
  dropHint: 'Re-encoded with this browser’s own video encoder; nothing is uploaded',
  reading: 'Reading the video',
  checking: 'Checking what this browser can encode',
  reencoding: (width: number, height: number) => `Re-encoding at ${px(width)} × ${px(height)}`,
  reencodingSlow: (width: number, height: number) =>
    `Re-encoding at ${px(width)} × ${px(height)} while it plays (slower)`,
  facts: (length: string, width: number, height: number) =>
    `${length} · ${px(width)} × ${px(height)}`,
  alreadySmaller: (width: number, height: number) =>
    `This video is ${px(width)} × ${px(height)}, already no larger than the size chosen.`,
  alreadySmallerDetail: 'Choose a smaller size, or turn on “Allow enlarging”.',
  sameSize: (width: number, height: number) =>
    `This video is already ${px(width)} × ${px(height)}.`,
  sameSizeDetail: 'Choose another size to resize it.',
});
