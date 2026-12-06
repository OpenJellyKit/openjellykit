import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const playsText = (plays: number) =>
  plays === 0 ? 'loops forever' : plays === 1 ? 'plays once' : `plays ${formatNumber(plays)} times`;

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/gif-speed-changer', {
  speed: 'Speed',
  speedHelp: '200% plays twice as fast, 50% at half speed.',
  order: 'Play order',
  orderForward: 'As it is',
  orderReverse: 'Reversed',
  orderPingPong: 'Ping-pong',
  orderHelp:
    'Reversed and ping-pong rebuild every frame as a whole picture, so the file is written anew.',
  holdMinimum: 'Keep every delay at 20 ms or more',
  holdMinimumHelp: 'Browsers show a shorter delay as 100 ms, which slows the GIF down instead.',

  dropTitle: 'Drop an animated GIF here',
  dropHint: 'One GIF at a time. It is read on this device and never uploaded.',
  chooseAnother: 'Choose another GIF',
  opening: 'Reading the GIF',
  settings: 'Speed and order',
  original: 'Original',
  after: 'After the change',
  result: 'Result',
  save: 'Make the GIF',
  cancel: 'Cancel',
  download: 'Download GIF',
  writing: 'Writing the new delays',
  rebuilding: (done: number, total: number) => `Rebuilding frame ${done} of ${total}`,
  resultAlt: 'The GIF at its new speed',
  done: (bytes: number) => `Your GIF is ready: ${formatBytes(bytes)}.`,

  facts: (frames: number, width: number, height: number, plays: number) =>
    `${pluralize(frames, 'frame')}, ${formatNumber(width)} × ${formatNumber(height)} px, ${playsText(plays)}`,
  frames: 'Frames',
  length: 'One play lasts',
  frameRate: 'Average frame rate',
  delays: 'Delays',
  seconds: (value: number) => `${formatNumber(value, 2)} s`,
  fps: (value: number) => `${formatNumber(value, 1)} fps`,
  delayCount: (ms: number, count: number) => `${formatNumber(ms)} ms × ${formatNumber(count)}`,
  moreDelays: (count: number) => `and ${pluralize(count, 'other delay')}`,

  summaryOk: (seconds: number, fps: number) =>
    `One play will last ${formatNumber(seconds, 2)} s, about ${formatNumber(fps, 1)} frames a second.`,
  untouched:
    'Only the delays change: every frame keeps its pixels, colours, transparency and placement exactly, and the loop count stays.',
  rebuilt:
    'Reordering needs every frame as a whole picture, so the frames are rebuilt and written anew. Colours are kept exactly where a frame has 256 or fewer (counting transparency); busier frames are reduced to 256. The loop count stays.',
  rounded: (frames: number, worstMs: number) =>
    `GIF delays are stored in hundredths of a second, so ${pluralize(frames, 'frame')} ${
      frames === 1 ? 'was' : 'were'
    } rounded, by at most ${formatNumber(worstMs, 1)} ms.`,
  held: (frames: number) =>
    `${pluralize(frames, 'frame')} would be shorter than 20 ms, so ${
      frames === 1 ? 'it was' : 'they were'
    } held at 20 ms. That is as fast as browsers play a GIF.`,
  tooFast: (frames: number) =>
    `${pluralize(frames, 'frame')} will have a delay under 20 ms. Browsers show such a frame for 100 ms, so the GIF will look slower, not faster.`,
  longest: (frames: number) =>
    `${pluralize(frames, 'frame')} would be longer than the 655.35 s a GIF can store, so ${
      frames === 1 ? 'it was' : 'they were'
    } held there.`,
  shortInput: (frames: number) =>
    `${pluralize(frames, 'frame')} of the original ${
      frames === 1 ? 'has' : 'have'
    } a delay under 20 ms. Browsers show ${frames === 1 ? 'it' : 'them'} for 100 ms, and the new speed starts from that.`,

  oneFrame:
    'This GIF has a single frame, so there is no animation to speed up, slow down or reverse.',
  damaged: (frames: number) =>
    `This GIF is damaged: it breaks off after ${pluralize(frames, 'readable frame')}. Changing its speed would keep the damage, so it is refused.`,
  tooManyFrames: (max: number) =>
    `This GIF has more than ${formatNumber(max)} frames, more than this tool handles.`,
  tooBigToRebuild: (frames: number, width: number, height: number) =>
    `Rebuilding ${formatNumber(frames)} frames of ${formatNumber(width)} × ${formatNumber(height)} pixels needs more memory than this tool will use. Keep the order as it is to change only the speed, or use a shorter GIF.`,
  speedRange: (min: number, max: number) =>
    `Choose a speed from ${formatNumber(min)}% to ${formatNumber(max)}%.`,
});
