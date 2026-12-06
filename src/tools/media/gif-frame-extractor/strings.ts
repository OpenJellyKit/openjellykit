import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/gif-frame-extractor', {
  frames: 'Frames',
  allFrames: 'All',
  someFrames: 'A range',
  from: 'From frame',
  to: 'To frame',
  toHelp: 'A number past the last frame means up to the end.',
  picture: 'Each image shows',
  pictureFull: 'The whole picture',
  pictureRaw: 'Only that frame’s pixels',
  pictureHelp:
    'Many GIFs store only what changes between frames. The whole picture is what a viewer sees at that moment.',
  timing: 'Add a list of frame times (CSV)',
  action: 'Extract frames',
  dropTitle: 'Drop animated GIFs here',
  dropHint: 'Each GIF becomes a folder of PNG images, one per frame.',
  reading: 'Reading the GIF',
  frameOf: (done: number, total: number) => `Frame ${done} of ${total}`,
  summary: (frames: number, seconds: number, plays: number) =>
    `${pluralize(frames, 'frame')}, ${formatNumber(seconds, 2)} s, ${
      plays === 0 ? 'loops forever' : plays === 1 ? 'plays once' : `plays ${plays} times`
    }`,
  summaryDamaged: (frames: number) =>
    `Damaged near the end: ${pluralize(frames, 'frame')} can be read`,
  summaryCapped: (frames: number) => `Very long: the first ${formatNumber(frames)} frames are used`,
  badRange: (from: number, to: number) =>
    `The range starts at frame ${from} but ends at frame ${to}. The first frame must come first.`,
  pastEnd: (from: number, count: number) =>
    `This GIF has ${pluralize(count, 'frame')}, so there is no frame ${from} to start from.`,
  tooMuchWork: (frames: number, width: number, height: number) =>
    `${formatNumber(frames)} frames of ${formatNumber(width)} × ${formatNumber(height)} pixels are more than this tool can extract at once. Choose a shorter range.`,
});
