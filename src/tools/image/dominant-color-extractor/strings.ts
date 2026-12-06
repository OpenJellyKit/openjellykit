import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/dominant-color-extractor', {
  colors: 'Colors',
  method: 'Method',
  kmeans: 'Refined (k-means)',
  medianCut: 'Fast (median cut)',
  methodHelp:
    'Refined moves each color to the center of its pixels; fast stops at the first split.',
  order: 'Order',
  byShare: 'Most used first',
  byLightness: 'Light to dark',
  byHue: 'By hue',
  exportAs: 'Export as',
  hexList: 'Hex list',
  css: 'CSS variables',
  scss: 'Sass variables',
  tailwind4: 'Tailwind v4 (@theme)',
  tailwind3: 'Tailwind v3 config',
  json: 'JSON',
  name: 'Name',
  nameHelp: 'Used in variable names, for example --palette-1.',
  image: 'Image',
  dropImage: 'Drop an image here',
  chooseAnother: 'Choose another image',
  previewAlt: (name: string) => `The image being analyzed: ${name}`,
  mainColors: 'Main colors',
  export: 'Export',
  noImageYet: 'No image yet',
  noImageHint: 'Choose a photo, logo or screenshot and its main colors appear here.',
  analyzing: 'Finding colors',
  found: (count: number, sampled: number) =>
    `Found ${pluralize(count, 'color')} in ${pluralize(sampled, 'sampled pixel')}.`,
  fewer: (asked: number) =>
    `The picture has fewer distinct colors than the ${formatNumber(asked, 0)} asked for.`,
  share: (percent: number) => `${formatNumber(percent, 1)}%`,
  rgb: (r: number, g: number, b: number) => `rgb(${r}, ${g}, ${b})`,
  shareOf: (hex: string, percent: number) => `${hex}: ${formatNumber(percent, 1)}% of the image`,
  proportions: 'Proportions',
  proportionsAlt: (summary: string) => `Share of each color: ${summary}`,
  copyHex: (hex: string) => `${hex}`,
  copyExport: 'the export',
  download: 'Download',
});
