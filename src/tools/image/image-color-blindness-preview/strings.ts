import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/image-color-blindness-preview', {
  severity: 'Severity',
  severityHelp: 'Below 100% shows the milder forms: protanomaly, deuteranomaly and tritanomaly.',
  showOriginal: 'Include the original',
  labels: 'Label each view',
  paneSize: 'Size of each view',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  chooseImage: 'Choose an image to preview',
  imageHint: 'A photo, chart, map or interface screenshot.',
  original: 'Original',
  protan: 'Protanopia (red-blind)',
  deutan: 'Deuteranopia (green-blind)',
  tritan: 'Tritanopia (blue-blind)',
  achroma: 'Achromatopsia (no color)',
  protanMild: (percent: number) => `Protanomaly, ${percent}%`,
  deutanMild: (percent: number) => `Deuteranomaly, ${percent}%`,
  tritanMild: (percent: number) => `Tritanomaly, ${percent}%`,
  achromaMild: (percent: number) => `Reduced color, ${percent}%`,
  alt: (views: string) => `The image shown as seen with: ${views}`,
});
