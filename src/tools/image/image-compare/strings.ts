import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-compare', {
  view: 'View',
  slider: 'Slider',
  side: 'Side by side',
  diff: 'Difference',
  position: 'Divider',
  positionHelp: 'Drag, or use the arrow keys: the first image shows to the left of the divider.',
  tolerance: 'Tolerance',
  toleranceHelp: 'Differences up to this share of full brightness count as the same.',
  percent: '%',
  before: 'First image',
  after: 'Second image',
  dropFirst: 'Drop the first image',
  dropSecond: 'Drop the second image',
  dropHint: 'Or drop both at once.',
  swap: 'Swap images',
  clear: 'Clear',
  result: 'Comparison',
  emptyTitle: 'Add two images to compare',
  emptyText:
    'Drop a before and an after, two exports or two versions of a design. Nothing leaves your device.',
  oneMore: 'Add the second image to compare.',
  opening: 'Opening the images',
  comparing: 'Comparing pixels',
  fileInfo: (name: string, width: number, height: number) => `${name}: ${width} × ${height} px`,
  figureCaption: (label: string, name: string, width: number, height: number) =>
    `${label}: ${name}, ${width} × ${height} px`,
  beforeAlt: (name: string) => `First image, ${name}`,
  afterAlt: (name: string) => `Second image, ${name}`,
  sliderAlt: (first: string, second: string, percent: number) =>
    `${first} on the left ${percent}% and ${second} on the right`,
  mapAlt: (changed: string) =>
    `Difference map: ${changed} changed pixels in magenta over a faint grey copy of the first image`,
  downloadMap: 'Download map (PNG)',
  identical: 'The images are identical, pixel for pixel.',
  withinTolerance: 'No pixel differs by more than the tolerance.',
  differ: (changed: number, total: number, share: string) =>
    `${pluralize(changed, 'pixel')} of ${formatNumber(total, 0)} ${changed === 1 ? 'differs' : 'differ'} (${share}).`,
  changedPixels: 'Pixels changed',
  share: 'Share of the image',
  largest: 'Largest difference',
  largestHint: 'Of full brightness, on any channel',
  mean: 'Average difference',
  area: 'Area with changes',
  areaValue: (width: number, height: number, x: number, y: number) =>
    `${width} × ${height} px at ${x}, ${y}`,
  noArea: 'None',
  percentValue: (value: string) => `${value}%`,
  underHundredth: 'under 0.01%',
  stretched: (width: number, height: number, toWidth: number, toHeight: number) =>
    `The second image is ${width} × ${height} px, so it was stretched to ${toWidth} × ${toHeight} px, the size of the first, before comparing.`,
  shapeDiffers:
    'The two images have different proportions, so the stretched second image is distorted and many pixels will differ.',
  tooLargeToDiff: (megapixels: string) =>
    `The difference map works on images up to ${megapixels} megapixels. The slider and side-by-side views still work.`,
});
