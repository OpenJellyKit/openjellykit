import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Sizes in the KB of 1,000 bytes that the target is typed in, so the two numbers compare. */
const kb = (bytes: number) => `${formatNumber(bytes / 1000, 1)} KB`;

export const s = defineStrings('image/compress-image-to-size', {
  targetSize: 'Target size',
  kb: 'KB',
  targetHelp: '1 KB is counted as 1,000 bytes, so the file also passes forms that count 1,024.',
  saveAs: 'Save as',
  webp: 'WebP',
  minQuality: 'Lowest quality allowed',
  minQualityHelp: 'The search never goes below this quality.',
  allowResize: 'Shrink the dimensions if needed',
  allowResizeHelp: 'When the lowest quality is still too big, the picture is made smaller.',
  background: 'Background for transparency',
  action: 'Compress',
  dropImages: 'Drop images here',
  dropHint: 'JPEG, PNG, WebP, GIF, BMP, AVIF, HEIC, and TIFF where your browser opens it',
  badTarget: 'Enter a target size of at least 1 KB.',
  tooBigAtLowest: (smallest: number, target: number) =>
    `At the lowest quality allowed this image is still ${kb(smallest)}, over the ${kb(target)} target.`,
  tooBigAtLowestHelp:
    'Turn on shrinking the dimensions, lower the lowest quality allowed, or raise the target.',
  cannotReach: (target: number) =>
    `This image cannot be brought under ${kb(target)}, even at a few pixels across.`,
  cannotReachHelp: 'Raise the target size or lower the lowest quality allowed.',
  trying: (width: number, height: number, quality: number) =>
    `Trying ${width} × ${height} px at quality ${quality}`,
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  animated: (width: number, height: number) =>
    `Animated, ${width} × ${height} px: only the first frame is kept`,
});
