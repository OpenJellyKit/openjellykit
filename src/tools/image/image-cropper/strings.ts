import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/image-cropper', {
  // Options
  aspect: 'Aspect ratio',
  free: 'Free',
  ratio: (width: number, height: number) => `${width}:${height}`,
  ratioToOne: (width: string) => `${width}:1`,
  swapped: 'Turned on its side',
  swapAspect: 'Swap aspect',
  swapAspectLabel: (to: string) => `Swap aspect to ${to}`,
  saveAs: 'Save as',
  sameAsOriginal: 'Same as original',
  webp: 'WebP',
  quality: 'Quality',
  qualityHelp: 'Higher keeps more detail and makes a larger file.',
  losslessNote: 'PNG keeps every pixel exactly as it is.',

  // Getting a picture
  dropTitle: 'Drop an image to crop',
  dropHint: 'or choose one, or paste it. PNG, JPEG, WebP, GIF, BMP, SVG, HEIC and more',
  emptyTitle: 'No image yet',
  emptyHint: 'Drop, paste or choose a picture. It is cropped on this device and never uploaded.',
  useSample: 'Try a sample picture',
  opening: 'Opening the picture…',
  sampleName: 'sample-picture.png',
  removeImage: 'Remove image',
  warningTitle: 'Large file',
  animatedNote: 'This picture is animated. Only its first frame is cropped.',

  // The stage
  picture: 'Picture',
  stageLabel: (name: string) => `${name}, with the area to keep marked on it`,
  cropLabel: (selection: string) =>
    `Crop area, ${selection}. Arrow keys move it one pixel, with Shift ten. Hold Alt to resize it.`,
  selection: (width: string, height: string, x: string, y: string) =>
    `${width} × ${height} px, ${x} px from the left and ${y} px from the top`,
  handle: 'Drag to resize',
  sourceFooter: (name: string, width: number, height: number) =>
    `${name} · ${width} × ${height} px`,

  // Turning and mirroring
  adjust: 'Turn and mirror',
  rotateLeft: 'Rotate left 90°',
  rotateLeftWord: 'Rotate left',
  rotateRight: 'Rotate right 90°',
  rotateRightWord: 'Rotate right',
  flipHorizontal: 'Flip horizontal',
  flipHorizontalWord: 'Flip horizontal',
  flipVertical: 'Flip vertical',
  flipVerticalWord: 'Flip vertical',
  reset: 'Reset the crop',
  resetWord: 'Reset',
  turned: (width: number, height: number) => `Turned. The picture is now ${width} × ${height} px.`,
  mirrored: 'Mirrored.',
  wasReset: 'Back to the whole picture.',

  // Numbers
  selectionTitle: 'Crop area',
  x: 'X',
  y: 'Y',
  width: 'Width',
  height: 'Height',
  px: 'px',
  numbersHelp: 'In pixels of the picture, measured from its top left corner.',

  // Output
  output: 'Output',
  outputSize: 'Size',
  outputAspect: 'Shape',
  outputChange: 'Against the original',
  dimensions: (width: string, height: string) => `${width} × ${height} px`,
  wholePicture: 'The whole picture',
  percent: (value: number) => `${value}%`,
  underOnePercent: 'under 1%',
  less: (pixels: string) => `−${pixels}`,
  delta: (width: string, height: string, percent: string) =>
    `${width} × ${height} px, ${percent} of the pixels`,
  reducedNote: (width: number, height: number, megapixels: string) =>
    `This device draws at most ${megapixels} megapixels at once, so this crop is saved at ${width} × ${height} px. Select a smaller area to keep every pixel.`,
  ready: 'Crop ready',
  readyDetail: (dimensions: string, format: string) => `${dimensions} · ${format}`,
  resultLabel: 'Cropped image',

  // Failures
  noPixels: 'This picture has no pixels to crop.',
  noDrawing: 'This browser could not draw the picture. Reload the page and try again.',
});
