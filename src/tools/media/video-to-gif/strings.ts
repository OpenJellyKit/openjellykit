import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/video-to-gif', {
  start: 'Start',
  end: 'End',
  endHelp: '0 means the end of the video.',
  seconds: 's',
  fps: 'Frames per second',
  fpsValue: (fps: number) => `${fps} fps`,
  width: 'Width',
  widthHelp: 'The GIF is never larger than the video.',
  px: 'px',
  colors: 'Colors',
  dither: 'Dithering',
  ditherNone: 'None (flat, smallest)',
  ditherOrdered: 'Ordered (pattern, steady)',
  ditherFloyd: 'Floyd–Steinberg (smoothest)',
  palette: 'Palette',
  palettePerFrame: 'Per frame (best colors)',
  paletteShared: 'Shared (no flicker, smaller)',
  plays: 'Play count',
  playsHelp: '0 loops forever; 1 plays once.',
  dropTitle: 'Drop a video here',
  dropHint: 'MP4 and WebM open in every current browser; other formats depend on the browser.',
  opening: 'Opening the video…',
  preview: 'Video',
  frameAt: (time: string) => `The video frame at ${time}`,
  scrubber: 'Position',
  back1s: 'Back one second',
  back1f: 'Back one frame',
  forward1f: 'Forward one frame',
  forward1s: 'Forward one second',
  useStart: 'Start here',
  useEnd: 'End here',
  chooseAnother: 'Choose another video',
  settings: 'GIF settings',
  facts: (length: string, width: number, height: number) =>
    `${length} long, ${formatNumber(width)} × ${formatNumber(height)} pixels`,
  plan: (frames: number, seconds: number, width: number, height: number) =>
    `${pluralize(frames, 'frame')} over ${formatNumber(seconds, 2)} s at ${formatNumber(width)} × ${formatNumber(height)} pixels.`,
  estimate: (bytes: number) => `Estimated size: about ${formatBytes(bytes)}.`,
  largeWarning:
    'GIF files are large: a few seconds of video can take several megabytes. For a smaller file, shorten the clip, lower the frame rate or width, use fewer colors or a shared palette.',
  make: 'Make GIF',
  cancel: 'Cancel',
  makeAgain: 'Make GIF again',
  withShortcut: (action: string, keys: string) => `${action} (${keys})`,
  // The result bar. Its name tells it apart from the pane that shows the GIF.
  resultBar: 'Save or share the GIF',
  gifReady: 'GIF ready',
  frames: (count: number, width: number, height: number) =>
    `${pluralize(count, 'frame')}, ${width} × ${height} px`,
  capturing: (done: number, total: number) => `Taking frame ${done} of ${total}`,
  encoding: 'Encoding the GIF',
  result: 'GIF',
  resultAlt: (seconds: number) => `The animated GIF, ${formatNumber(seconds, 2)} seconds long`,
  resultSize: (bytes: number, estimate: number) =>
    `${formatBytes(bytes)} (estimated ${formatBytes(estimate)})`,
  done: (bytes: number) => `GIF ready: ${formatBytes(bytes)}.`,
  download: 'Download GIF',
});
