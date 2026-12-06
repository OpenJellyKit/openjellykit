import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const seconds = (ms: number) => `${formatNumber(ms / 1000, 2)} s`;

const playsPhrase = (plays: number) =>
  plays === 0 ? 'loops forever' : plays === 1 ? 'plays once' : `plays ${formatNumber(plays)} times`;

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/add-text-to-gif', {
  // Options
  text: 'Text',
  textPlaceholder: 'Type your caption. Press Enter for a new line.',
  defaultText: 'Hello!',
  font: 'Font',
  sans: 'Sans serif',
  serif: 'Serif',
  mono: 'Monospace',
  display: 'Condensed bold',
  handwriting: 'Handwriting',
  bold: 'Bold',
  size: 'Text size',
  sizeHelp: 'As a share of the GIF’s width.',
  percent: '%',
  color: 'Text color',
  outline: 'Outline',
  outlineHelp: 'Thickness as a share of the text size. 0 for none.',
  outlineColor: 'Outline color',
  position: 'Position',
  topLeft: 'Top left',
  top: 'Top',
  topRight: 'Top right',
  left: 'Middle left',
  center: 'Centre',
  right: 'Middle right',
  bottomLeft: 'Bottom left',
  bottom: 'Bottom',
  bottomRight: 'Bottom right',
  offsetX: 'Nudge across',
  offsetXHelp: 'Moves the text right, or left below 0, as a share of the width.',
  offsetY: 'Nudge down',
  offsetYHelp: 'Moves the text down, or up below 0, as a share of the height.',
  motion: 'Motion',
  still: 'None: stays in place',
  scrollLeft: 'Scroll right to left',
  scrollRight: 'Scroll left to right',
  slideLeft: 'Slide in from the left',
  slideUp: 'Slide in from below',
  fadeIn: 'Fade in',
  blink: 'Blink (half a second on, half off)',
  motionHelp:
    'Motion runs over the frames that carry the text. Scrolling text stays on one line unless you break it.',
  frames: 'Frames with text',
  allFrames: 'All',
  someFrames: 'A range',
  from: 'From frame',
  to: 'To frame',
  background: 'Fill for see-through areas',
  backgroundHelp:
    'The saved GIF has no see-through pixels, so any transparent part of the original is filled with this color.',
  palette: 'Colors',
  sharedPalette: 'Steady',
  framePalette: 'Per frame',
  paletteHelp:
    'Steady uses one set of 256 colors for every frame, so nothing flickers. Per frame picks 256 for each frame: richer, but still areas can shimmer.',
  dither: 'Smooth gradients (dither)',
  ditherHelp:
    'Mixes neighbouring colors in a fixed pattern. Leave it off for flat colors and crisp text.',

  // Page
  dropTitle: 'Drop an animated GIF here',
  dropHint: 'Or choose one, or paste it. It stays on this device.',
  chooseAnother: 'Choose another GIF',
  trySample: 'Try a sample GIF',
  opening: 'Reading the GIF',
  preview: 'Preview',
  settings: 'Text and settings',
  frame: 'Frame',
  previousFrame: 'Previous frame',
  nextFrame: 'Next frame',
  frameHint: (delayMs: number) => `Shown for ${formatNumber(delayMs)} ms`,
  previewAlt: (index: number, text: string) =>
    `Frame ${formatNumber(index)} with the text “${text}”`,
  previewAltNone: (index: number) => `Frame ${formatNumber(index)}, which has no text`,
  facts: (width: number, height: number, frames: number, durationMs: number, plays: number) =>
    `${formatNumber(width)} × ${formatNumber(height)} px, ${pluralize(frames, 'frame')}, ${seconds(durationMs)} a play, ${playsPhrase(plays)}`,
  previewNote:
    'The preview shows exact colors. The saved GIF re-chooses its colors, 256 at most, so it can differ slightly, and its file size will change.',
  noTextYet: 'Type some text to put on the GIF. Nothing is made until there is text.',
  cutOff:
    'The text is larger than the picture, so part of it will be cut off. Make it smaller or shorter.',
  offPicture:
    'The nudges have moved the text wholly off the picture, so no frame would show it. Bring it back with the position or the nudges.',
  textFrames: (from: number, to: number, total: number) =>
    from === 1 && to === total
      ? `Text on all ${pluralize(total, 'frame')}.`
      : `Text on frames ${formatNumber(from)} to ${formatNumber(to)} of ${formatNumber(total)}.`,
  make: 'Add text and save GIF',
  cancel: 'Cancel',
  composing: (frame: number, total: number) =>
    `Drawing frame ${formatNumber(frame)} of ${formatNumber(total)}`,
  encoding: 'Choosing colors and writing the GIF',
  result: 'Your GIF',
  download: 'Download GIF',
  done: (frames: number, bytes: number) =>
    `GIF ready: ${pluralize(frames, 'frame')}, ${formatBytes(bytes)}.`,
  sizes: (before: number, after: number) =>
    `Original ${formatBytes(before)}, new file ${formatBytes(after)}.`,
  keptTiming: (plays: number) =>
    `Every frame keeps its delay, and the GIF still ${playsPhrase(plays)}.`,
  hadTransparency: (color: string) =>
    `This GIF had see-through areas. In the new file, which has none, they are filled with ${color}.`,
  raisedDelays: (count: number) =>
    `${pluralize(count, 'frame')} had a delay under 20 ms, which browsers show as 100 ms; ${
      count === 1 ? 'it is' : 'they are'
    } saved as 100 ms, so the GIF plays as it did.`,
  truncated:
    'The file ended early or held damaged data. The frames that could be read were kept, as a browser would show them.',
  resultAlt: (text: string) => `Your GIF with the text “${text}”`,

  // Errors
  noText: 'There is no text to add. Type something first.',
  textTooLarge:
    'This text is too large to draw. Make it smaller or shorter, or break it into lines.',
  tooManyFrames: (max: number) =>
    `This GIF has more than ${formatNumber(max)} frames, more than this tool can re-encode.`,
  tooManyFramesDetail: 'Choose a shorter GIF, or cut frames from this one first.',
  tooWide: (width: number, height: number, max: number) =>
    `This GIF is ${formatNumber(width)} × ${formatNumber(height)} pixels; sides of up to ${formatNumber(max)} pixels can be saved.`,
  tooMuch: (frames: number, width: number, height: number, millions: number) =>
    `This GIF is too big to edit in a browser tab: ${pluralize(frames, 'frame')} of ${formatNumber(width)} × ${formatNumber(height)} pixels. The limit is ${formatNumber(millions)} million pixels across all frames.`,
  tooMuchDetail:
    'Every frame is held in memory while the new file is written. Resize the GIF or cut frames first.',
  rangeStartsAfter: (from: number, total: number) =>
    `The range starts at frame ${formatNumber(from)}, but this GIF has only ${pluralize(total, 'frame')}.`,
  rangeEndsAfter: (to: number, total: number) =>
    `The range ends at frame ${formatNumber(to)}, but this GIF has only ${pluralize(total, 'frame')}.`,
  rangeBackwards: 'The last frame of the range comes before the first. Swap them.',
});
