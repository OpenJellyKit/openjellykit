import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-compressor', {
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  saveAs: 'Save as',
  sameAsOriginal: 'Same as original',
  webpSmallest: 'WebP (usually smallest)',
  withNote: (line: string, note: string) => `${line}. ${note}`,
  sameBecomesEverywhere: (source: string, target: string) =>
    `Same as original saves it as ${target}: browsers cannot save ${source}`,
  sameBecomesHere: (source: string, target: string) =>
    `Same as original saves it as ${target}: this browser cannot save ${source}`,
  quality: 'Quality',
  longestSideAtMost: 'Longest side at most',
  px: 'px',
  n0KeepsTheOriginalDimensions: '0 keeps the original dimensions.',
  backgroundForTransparency: 'Background for transparency',
  compressImages: 'Compress images',
  compressed: (count: number) => `${pluralize(count, 'image')} compressed`,
  dropImagesHere: 'Drop images here',
  openedAt: (dimensions: string, width: number, height: number) =>
    `${dimensions}; this device can open it only at ${width} × ${height} px`,
  animatedFirstFrameOnly: (dimensions: string) =>
    `${dimensions}, animated: only the first frame is kept`,
});
