import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/short-video-safe-zones', {
  // Options
  platform: 'Platform',
  allThree: 'All three',
  nameAll: 'at least one of TikTok, Reels and Shorts',
  nameTiktok: 'TikTok',
  nameReels: 'Instagram Reels',
  nameShorts: 'YouTube Shorts',
  tiktok: 'TikTok',
  reels: 'Reels',
  shorts: 'Shorts',
  fit: 'Frame on screen',
  fitContain: 'Whole frame',
  fitCover: 'Fill screen',
  fitHelp:
    'A frame that is not 9:16 either shows whole with bars around it, or fills the screen with its edges cut off.',
  labels: 'Name the zones',
  shade: 'Shade covered areas',

  // Input
  dropTitle: 'Drop a frame or a video',
  dropHint: 'A screenshot, a still or a short video. It stays on this device.',
  trySample: 'Try a sample frame',
  chooseAnother: 'Choose another file',
  sampleName: 'Sample frame',
  opening: 'Opening…',
  frameAt: 'Frame at',
  timeOf: (at: string, total: string) => `${at} of ${total}`,
  seconds: 's',

  // Preview
  preview: 'Safe zones',
  previewAlt: (platform: string) =>
    `Your frame on a 9:16 phone screen. The parts covered by buttons and text in ${platform} are shaded, and the clear area is outlined.`,
  emptyTitle: 'No frame yet',
  emptyHint:
    'Add a still from your video, or the video itself, to see where each app puts its buttons, caption and top bar.',
  downloadPng: 'Download PNG',
  overlayFilename: 'safe-zones',

  // Zone labels drawn on the preview
  zoneTop: 'Top bar',
  zoneBottom: 'Caption, name and sound',
  zoneRight: 'Buttons',
  zoneLeft: 'Edge',
  zoneClear: 'Clear',

  // Readout
  details: 'Details',
  frame: 'Frame',
  aspect: 'Aspect ratio',
  clearArea: 'Clear area in your frame',
  clearShare: 'Frame left clear',
  clearLeft: 'Clear from left edge',
  clearRight: 'Clear up to',
  clearTop: 'Clear from top edge',
  clearBottom: 'Clear down to',
  pixels: (value: number) => `${formatNumber(value)} px`,
  size: (width: number, height: number) => `${formatNumber(width)} × ${formatNumber(height)} px`,
  percent: (value: number) => `${formatNumber(value, 0)}%`,
  positionHint: 'Measured in the pixels of your own frame, from its top-left corner.',
  summaryNineBySixteen: (platform: string) =>
    `Keep text and faces inside the outlined area. The shaded parts are covered by buttons and text in ${platform}.`,
  summaryOtherShape: (ratio: string) =>
    `This frame is ${ratio}, not 9:16, so it will not fill a phone screen exactly. Check the zones with both ways of showing it.`,
  barsNote: (side: string) =>
    `With the whole frame shown, bars fill the ${side}. Text placed near those bars may still be covered.`,
  barsTopBottom: 'top and bottom',
  barsSides: 'left and right',
  cropNote: (horizontal: number, vertical: number) =>
    `Filling the screen cuts off ${formatNumber(horizontal)} px at each side and ${formatNumber(vertical)} px at the top and bottom of your frame.`,
  nothingClear: 'None of this frame is clear of the app’s buttons and text.',
  approximate:
    'The zones are approximations measured from typical phone layouts. Each app changes its interface from time to time, and a longer caption reaches higher.',

  // Errors
  badSize: 'This frame has no usable size.',
  tooLarge: (width: number, height: number) =>
    `This frame is ${formatNumber(width)} × ${formatNumber(height)} pixels. The largest this tool takes is 16,384 pixels a side.`,
  cannotPlay:
    'This browser cannot play this video, so no frame can be taken from it. Try an MP4 (H.264) file, or take a screenshot of the frame and add that instead.',
  noPicture: 'This file has no picture to check. Add a video with a picture track, or an image.',
  tookTooLong: 'The video took too long to open. Try a shorter clip or a screenshot of the frame.',

  // Sample frame
  sampleHeadline: '3 mistakes\nnew editors make',
  sampleFooter: 'Follow for part 2',
});
