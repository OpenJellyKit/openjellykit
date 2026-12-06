import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/batch-image-rotate', {
  turn: 'Turn',
  right: '90° right',
  upsideDown: '180°',
  left: '90° left',
  noTurn: 'None',
  flipH: 'Mirror left to right',
  flipV: 'Mirror top to bottom',
  flipHelp: 'Mirrors each original picture before it is turned.',
  saveAs: 'Save as',
  sameAsOriginal: 'Same as original',
  webp: 'WebP',
  quality: 'Quality',
  qualityHelp: 'Used for JPEG and WebP output. 92 keeps visible detail intact.',
  rotateAll: 'Rotate all',
  dropImages: 'Drop images here',
  dropHint: 'GIF, BMP, HEIC and TIFF come out as PNG; JPEG, PNG and WebP keep their format',
  nothingToDo: 'Choose a turn or a mirror: with neither, the images would come out unchanged.',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  animated: (width: number, height: number) =>
    `Animated, ${width} × ${height} px: only the first frame is kept`,
});
