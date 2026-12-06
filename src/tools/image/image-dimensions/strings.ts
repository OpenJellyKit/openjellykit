import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-dimensions', {
  dropTitle: 'Drop images to measure',
  dropHint:
    'One or many: JPEG, PNG, WebP, GIF, AVIF, BMP, HEIC, and TIFF where your browser opens it',
  emptyTitle: 'No images yet',
  emptyText: 'Add images to see their width, height, aspect ratio, megapixels and file size.',
  measuring: (done: number, total: number) => `Measuring ${done} of ${total}`,
  clear: 'Clear',
  file: 'File',
  type: 'Type',
  width: 'Width',
  height: 'Height',
  aspect: 'Aspect ratio',
  megapixels: 'Megapixels',
  fileSize: 'File size',
  unknownType: 'Unknown',
  notMeasured: 'Not measured',
  measured: (count: number) => `Measured ${pluralize(count, 'image')}`,
  measuredSome: (done: number, total: number) => `Measured ${done} of ${pluralize(total, 'image')}`,
  table: 'Dimensions',
  csv: 'As CSV',
  animatedNote: (names: string) => `Animated: ${names}. The size shown is the size of every frame.`,
  storedNote: (names: string) =>
    `This browser could not open ${names}, so the size is read from the file header as stored, before any camera rotation.`,
  failedNote: (name: string, reason: string) => `${name}: ${reason}`,
  unreadable: 'This file could not be read as an image.',
  px: (value: number) => `${value.toLocaleString('en-US')} px`,
});
