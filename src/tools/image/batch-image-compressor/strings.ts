import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/batch-image-compressor', {
  aimFor: 'Aim for',
  aQuality: 'A quality',
  aFileSize: 'A file size',
  aimHelp: 'A file size finds the best quality under your target, image by image.',
  saveAs: 'Save as',
  sameAsOriginal: 'Same as original',
  webpSmallest: 'WebP (usually smallest)',
  withNote: (line: string, note: string) => `${line}. ${note}`,
  sameBecomesEverywhere: (source: string, target: string) =>
    `Same as original saves it as ${target}: browsers cannot save ${source}`,
  sameBecomesHere: (source: string, target: string) =>
    `Same as original saves it as ${target}: this browser cannot save ${source}`,
  quality: 'Quality',
  targetSize: 'Largest file size',
  kb: 'KB',
  targetHelp: '1 KB is 1,024 bytes. Each image gets the highest quality that fits.',
  longestSide: 'Longest side at most',
  px: 'px',
  longestSideHelp: '0 keeps the original dimensions. Smaller pictures are never enlarged.',
  background: 'Background for transparency',
  compressAll: 'Compress all',
  dropImages: 'Drop images here',
  dropHint: 'JPEG, PNG, WebP, GIF, BMP, AVIF, HEIC, and TIFF where your browser opens it',
  pngHasNoTarget: 'PNG is lossless, so it cannot be squeezed to a file size.',
  pngHasNoTargetHelp: 'Choose JPEG or WebP to aim for a size, or aim for a quality with PNG.',
  searching: 'Finding the best quality for the target',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  animated: (width: number, height: number) =>
    `Animated, ${width} × ${height} px: only the first frame is kept`,
});
