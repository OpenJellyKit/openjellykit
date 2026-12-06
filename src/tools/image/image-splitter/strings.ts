import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-splitter', {
  rows: 'Rows',
  columns: 'Columns',
  format: 'Save tiles as',
  original: 'Same as the image',
  png: 'PNG',
  jpeg: 'JPEG',
  formatHelp: 'Formats this browser cannot write, such as GIF or BMP, are saved as PNG.',
  split: 'Split image',
  dropImageHere: 'Drop an image here',
  decoding: 'Opening the image',
  tileOf: (done: number, total: number) => `Saving tile ${done} of ${total}`,
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is split`,

  mode: 'Split into',
  grid: 'Rows and columns',
  slidesMode: 'Carousel slides',
  slideSize: 'Slide size',
  portrait: '1080 × 1350 (4:5)',
  square: '1080 × 1080 (1:1)',
  count: 'Number of slides',
  auto: 'From the picture',
  set: 'Choose',
  countHelp: 'From the picture picks the number of slides that crops the least.',
  slides: 'Slides',
  fit: 'Picture on the slides',
  crop: 'Fill and crop',
  pad: 'Fit with a border',
  fitHelp:
    'Fill crops the overflow evenly from both sides; fit shows the whole picture on a background colour.',
  background: 'Background colour',
  guide: 'Add a seam guide',
  guideHelp:
    'One extra picture, not a slide: the whole image with the cuts marked and any cropped part shaded.',
  slideOf: (done: number, total: number) => `Saving slide ${done} of ${total}`,
  drawingGuide: 'Drawing the seam guide',
  emptyImage: 'This image has no pixels to split.',
});
