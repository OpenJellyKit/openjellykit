import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const count = (value: number) => value.toLocaleString('en-US');
const seconds = (ms: number) =>
  `${(ms / 1000).toLocaleString('en-US', { maximumFractionDigits: 2 })} s`;
const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
};

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/gif-resizer-optimizer', {
  // Options
  px: 'px',
  width: 'Largest width',
  widthHelp: '0 keeps the width. The height follows, so the picture keeps its shape.',
  height: 'Largest height',
  heightHelp: '0 keeps the height. A GIF is never made larger than it is.',
  crop: 'Crop',
  cropBy: 'Crop by',
  byRatio: 'Shape',
  byBox: 'Pixels',
  ratio: 'Shape (width : height)',
  position: 'Keep',
  middle: 'The middle',
  start: 'Top or left',
  end: 'Bottom or right',
  positionHelp: 'Which part of the picture the crop keeps.',
  cropX: 'Left edge',
  cropY: 'Top edge',
  cropWidth: 'Crop width',
  cropWidthHelp: '0 reaches the right edge of the picture.',
  cropHeight: 'Crop height',
  cropHeightHelp: '0 reaches the bottom of the picture.',
  keepEvery: 'Keep every Nth frame',
  keepEveryHelp:
    '1 keeps every frame. 2 keeps every second frame, and each kept frame shows for as long as the ones dropped after it.',
  colors: 'Colors per frame, at most',
  colorsHelp:
    'Without scaling, 256 keeps the colors exactly when all the frames as shown use at most 256 colors between them, see-through counting as one. Scaling down blends in new colors.',

  // Layout
  dropTitle: 'Drop a GIF here',
  dropHint: 'Or choose one, or paste it. It stays on this device.',
  chooseAnother: 'Choose another GIF',
  trySample: 'Try a sample GIF',
  settings: 'Settings',
  run: 'Make the new GIF',
  cancel: 'Cancel',
  opening: 'Reading the GIF',
  result: 'Result',
  download: 'Download the new GIF',
  downloadOriginal: 'Download the original',
  downloadAnyway: 'Download the new GIF anyway',
  original: 'Original',
  newGif: 'New GIF',
  previewAlt: (width: number, height: number, x: number, y: number) =>
    `The GIF, with the part the crop keeps outlined: ${count(width)} × ${count(height)} pixels from ${count(x)} across and ${count(y)} down.`,
  resultAlt: 'The new GIF, playing',
  cropPreviewTitle: 'What the crop keeps',
  cropSummary: (width: number, height: number, x: number, y: number) =>
    `${count(width)} × ${count(height)} pixels, from ${count(x)} across and ${count(y)} down.`,
  sourceFacts: (size: string, width: number, height: number, frames: number, ms: number) =>
    `${size}, ${count(width)} × ${count(height)} pixels, ${pluralize(frames, 'frame')}, ${seconds(ms)}`,

  // Progress
  stageCompose: 'Measuring the frames',
  stageFrames: 'Building the frames',
  stageWrite: 'Writing the GIF',
  progressOf: (stage: string, done: number, total: number) =>
    `${stage}: ${count(done)} of ${count(total)}`,

  // Errors
  tooManyInputFrames: (max: number) =>
    `This GIF has more than ${count(max)} frames, more than this tool reads.`,
  tooMuchWork: (frames: number, width: number, height: number) =>
    `This GIF is ${pluralize(frames, 'frame')} of ${count(width)} × ${count(height)} pixels, too much to rebuild here.`,
  tooMuchWorkDetail: (millions: number) =>
    `The limit is ${count(millions)} million pixels across all frames (frames × width × height).`,
  tooManyOutputFrames: (frames: number, max: number) =>
    `The new GIF would have ${count(frames)} frames; this tool writes at most ${count(max)}.`,
  tooManyOutputFramesDetail: 'Keep every second frame, or every third, to make fewer.',
  tooWide: (width: number, height: number, max: number) =>
    `The new GIF would be ${count(width)} × ${count(height)} pixels; this tool writes at most ${count(max)} pixels a side.`,
  tooWideDetail: 'Set a largest width or height, or crop the picture.',
  cropOutside: (width: number, height: number) =>
    `The crop reaches outside the picture, which is ${count(width)} × ${count(height)} pixels.`,
  cropOutsideDetail:
    'Make the left edge plus the crop width at most the picture’s width, and the top edge plus the crop height at most its height.',

  // Result
  smaller: (after: string, before: string, percent: string) =>
    `The new GIF is ${percent} smaller: ${after} instead of ${before}.`,
  notSmaller: (after: string, before: string, more: string) =>
    `The new GIF is not smaller: it is ${after}, ${more} more than the original ${before}.`,
  sameSize: (size: string) =>
    `The new GIF is not smaller: it is ${size}, the same size as the original.`,
  notSmallerAdvice:
    'The original is the smaller file, so it is the one offered first. Download the new GIF only if you need its new size, crop, frames or colors.',
  difference: 'Difference',
  less: (bytes: string, change: string) => `${bytes} less (${change})`,
  more: (bytes: string, change: string) => `${bytes} more (${change})`,
  noChange: 'None',
  dimensions: 'Width × height',
  frames: 'Frames',
  oneLoop: 'One play lasts',
  plays: 'Plays',
  colorsUsed: 'Colors per frame',
  size: (width: number, height: number) => `${count(width)} × ${count(height)}`,
  change: (before: string, after: string) => `${before} → ${after}`,
  frameCount: (frames: number) => count(frames),
  duration: (ms: number) => seconds(ms),
  times: (plays: number) =>
    plays === 0 ? 'Forever' : plays === 1 ? 'Once' : `${count(plays)} times`,
  colorsAfter: (colors: number, perFrame: boolean) =>
    perFrame
      ? `Up to ${count(colors)}, each frame with its own palette`
      : `${count(colors)}, one palette for every frame`,

  // Notes
  noteUnmarked: (frames: number) =>
    `This GIF has no end marker, or unreadable bytes after its last frame. Browsers play it anyway, and so does this tool: all ${pluralize(frames, 'frame')} were read, and the new GIF ends properly.`,
  noteCutShort: (frame: number) =>
    `This GIF is cut short: frame ${count(frame)} is incomplete. The part of it that arrived is used, and the rest of that frame shows what was under it.`,
  noteOneFrame: 'This GIF has one frame: it is a still picture, and the new GIF is one too.',
  noteNothingToDrop: 'With only one frame, there was no frame to drop.',
  noteDropped: (every: number, kept: number, total: number) =>
    `Every ${ordinal(every)} frame was kept, starting with the first: ${count(kept)} of ${count(total)}. Each shows for as long as the frames dropped after it, so one play lasts as long as before.`,
  noteShortDelays:
    'Some frames were stored with delays under 20 ms, which browsers show for 100 ms. They were written as 100 ms, so they play as before.',
  noteNotEnlarged: (width: number, height: number) =>
    `The picture is ${count(width)} × ${count(height)} pixels, already within the size asked for, so it was not enlarged.`,
  noteReduced:
    'The frames as shown hold more colors than the limit, so each color was replaced with the nearest one in a smaller palette.',
  noteBlended:
    'Making the picture smaller blends neighbouring pixels into new colors, so the colors were then reduced to fit a GIF palette.',
});
