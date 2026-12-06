import { formatBytes, formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/base64-to-image', {
  input: 'Base64 or data URI',
  inputLabel: 'Base64 text or data URI',
  placeholder: 'Paste data:image/png;base64,… or the Base64 on its own',
  loadSample: 'Load a sample',
  clear: 'Clear',
  result: 'Image',
  emptyTitle: 'Nothing decoded yet',
  emptyText:
    'Paste Base64 text or a data URI. The image appears here with its format, size and dimensions.',
  decoding: 'Decoding',
  save: (name: string) => `Save ${name}`,
  previewAlt: (format: string) => `The decoded ${format} image`,
  cannotShow: (format: string) =>
    `This browser cannot display ${format} images, but the file is intact and you can still save it.`,

  format: 'Format',
  dimensions: 'Dimensions',
  size: 'File size',
  declared: 'Declared type',
  frames: 'Animation',
  animated: 'Animated',
  still: 'Still',
  pixels: (width: number, height: number) => `${formatNumber(width)} × ${formatNumber(height)} px`,
  bytes: (bytes: number) => `${formatBytes(bytes)} (${formatNumber(bytes)} bytes)`,
  unknownSize: 'Shown once the preview loads',
  noIntrinsicSize: 'Not fixed: the picture scales to the space it is given',
  notDrawn: 'Not known: this browser cannot draw it',

  summary: (format: string, bytes: number) => `${format} image decoded: ${formatBytes(bytes)}.`,
  mismatch: (declared: string, actual: string) =>
    `The data URI says ${declared}, but the bytes are ${actual}. The file is saved as what the bytes are.`,
  svgNote:
    'SVG can contain scripts and links. It is shown here only as a picture, where none of that runs; open the saved file only where you trust it.',
  urlEncoded: 'This data URI is not Base64 but percent-encoded; it was read as such.',

  empty: 'There is no data to decode.',
  emptyDetail: 'The data URI ends at its comma. Paste the part after it as well.',
  notImage: (bytes: number) =>
    `This decodes to ${pluralize(bytes, 'byte')} that ${bytes === 1 ? 'is' : 'are'} not an image in any format this tool knows.`,
  notImageText: (start: string) => `The bytes are text that begins “${start}”.`,
  notImageBinary:
    'Recognised formats: PNG, JPEG, GIF, WebP, AVIF, BMP, ICO, SVG, TIFF, HEIC and JPEG XL.',
  badDataUri: 'This data URI is not written correctly.',
  badDataUriDetail: 'A data URI looks like data:image/png;base64, followed by the data.',
  badPercent: 'This data URI holds a broken percent sign escape, so it cannot be read.',

  sample:
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iODAiIHZpZXdCb3g9IjAgMCAxMjAgODAiPjxyZWN0IHdpZHRoPSIxMjAiIGhlaWdodD0iODAiIHJ4PSIxMCIgZmlsbD0iIzBiN2M3OCIvPjxjaXJjbGUgY3g9IjQwIiBjeT0iNDAiIHI9IjE4IiBmaWxsPSIjZmZkMTY2Ii8+PHBhdGggZD0iTTcwIDU4IDg4IDMwIDEwNiA1OFoiIGZpbGw9IiNmZmYiLz48L3N2Zz4=',
});
