import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/gif-maker', {
  delay: 'Time per frame',
  ms: 'ms',
  px: 'px',
  delays: 'Frame times (optional)',
  delaysHelp:
    'Milliseconds for each frame in order, separated by commas, e.g. 1000, 200, 200. Frames past the list use the time above.',
  delaysPlaceholder: '1000, 200, 200',
  plays: 'Play count',
  playsHelp: '0 loops forever; 1 plays once.',
  size: 'Longest side',
  sizeHelp: 'The GIF takes the shape of the first image, never larger than it.',
  fit: 'Other images',
  fitContain: 'Fit inside',
  fitCover: 'Fill and crop',
  fitStretch: 'Stretch',
  background: 'Background',
  backgroundHelp: 'Fills transparent areas and the space around images of another shape.',
  colors: 'Colors',
  dither: 'Dithering',
  ditherNone: 'None (flat areas)',
  ditherFloyd: 'Floyd–Steinberg (smooth photos)',
  ditherOrdered: 'Ordered (pattern, smaller files)',
  palette: 'Palette',
  palettePerFrame: 'Per frame (best colors)',
  paletteShared: 'Shared (no flicker)',
  action: 'Make GIF',
  dropTitle: 'Drop the images for your GIF',
  dropHint: 'Two or more. Drag them into the order they should play.',
  reading: (done: number, total: number) => `Preparing frame ${done} of ${total}`,
  encoding: 'Encoding the GIF',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  notANumber: (text: string) => `“${text}” in the frame times is not a number of milliseconds.`,
  delayOutOfRange: (text: string, min: string, max: string) =>
    `“${text}” in the frame times is outside ${min} to ${max} milliseconds.`,
  tooMuch: (frames: number, width: number, height: number) =>
    `${frames} frames at ${width} × ${height} pixels are too much to hold in memory. Choose a smaller size or fewer images.`,
});
