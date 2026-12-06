import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/tiff-to-png', {
  format: 'Save as',
  quality: 'JPEG quality',
  qualityHelp: 'Transparent areas become white in a JPEG.',
  action: 'Convert',
  dropTitle: 'Drop TIFF files here',
  dropHint: 'Every page of a multi-page TIFF becomes its own image.',
  reading: 'Reading the TIFF',
  pageOf: (done: number, total: number) => `Page ${done} of ${total}`,

  // What the file is, shown beside it before converting.
  summaryOne: (width: number, height: number) =>
    `${formatNumber(width)} × ${formatNumber(height)} px`,
  summaryMany: (pages: number) => pluralize(pages, 'page'),
  previewsSkipped: (count: number) =>
    `${pluralize(count, 'preview image')} inside the file ${count === 1 ? 'is' : 'are'} left out.`,
  pageSkipped: (page: number, reason: string) => `Page ${page} cannot be converted: ${reason}`,
  summaryWithNotes: (lead: string, notes: string) => `${lead}. ${notes}`,
  listCut: (pages: number) =>
    `The file’s list of pages is damaged after ${pages === 1 ? 'the first page' : `page ${pages}`}, so later pages, if any, cannot be found.`,
  morePagesSkipped: (count: number) =>
    `${pluralize(count, 'more page')} cannot be converted either.`,

  // Whole-file failures.
  notTiff: 'This file is not a TIFF image.',
  bigTiff:
    'This is a BigTIFF file (a variant for files over 4 GB), which this tool cannot read. Save it as a standard TIFF and try again.',
  damaged: 'This TIFF is damaged: its list of pages is cut short or points outside the file.',
  noPages: 'This TIFF holds no pages to convert.',
  tooManyPages: (max: number) =>
    `This TIFF lists more than ${formatNumber(max)} pages, which is more than this tool takes in one file.`,
  nothingConvertible: (reason: string) => `This TIFF cannot be converted: ${reason}`,

  // Why one page cannot be converted. Each completes a sentence.
  reasonCompression: (name: string) =>
    `it uses ${name} compression, which this tool cannot decode.`,
  reasonUnknownCompression: (code: number) =>
    `it uses a compression this tool does not know (number ${code}).`,
  compressionRle: 'CCITT modified Huffman',
  compressionOldJpeg: 'old-style JPEG',
  compressionNext: 'NeXT',
  compressionThunder: 'ThunderScan',
  compressionJbig: 'JBIG',
  compressionJpeg2000: 'JPEG 2000',
  compressionLzma: 'LZMA',
  compressionZstd: 'Zstandard',
  compressionWebp: 'WebP',
  compressionJpegXl: 'JPEG XL',
  compressionLerc: 'LERC',
  reasonFloat: 'its samples are floating-point numbers (scientific or HDR data), not colours.',
  reasonSigned: 'its samples are signed numbers (measurement data), not colours.',
  reasonPlanar:
    'it stores each colour channel as a separate plane, a layout this tool cannot read.',
  reasonDepth: (bits: string) => `it uses ${bits} bits per sample, which this tool cannot read.`,
  reasonColor: (name: string) => `it uses the ${name} colour model, which this tool cannot read.`,
  colorLab: 'CIE L*a*b*',
  colorLogLuv: 'LogLuv',
  colorRaw: 'camera raw',
  colorYcbcr: 'YCbCr (without JPEG compression)',
  colorInks: 'multi-ink',
  colorUnknown: (code: number) => `unknown (number ${code})`,
  reasonChannels: (count: number) =>
    `it has ${pluralize(count, 'channel')} per pixel, a layout this tool cannot read.`,
  reasonPredictor: 'it uses a predictor this tool cannot undo.',
  reasonTooLarge: (width: number, height: number, megapixels: number) =>
    `at ${formatNumber(width)} × ${formatNumber(height)} pixels it is larger than the ${formatNumber(megapixels, 1)} megapixels this browser can convert in one page.`,
  reasonDamaged: 'its image data is damaged or cut short.',
  pageFailed: (page: number) =>
    `Page ${page} could not be decoded: its image data is damaged or cut short.`,
  pageNoMemory: (page: number) =>
    `Page ${page} could not be decoded: it needs more memory than this browser allows.`,
  failureNoteName: (base: string) => `${base}-pages-not-converted.txt`,
  failureNote: (file: string, reasons: string[]) =>
    `Some pages of ${file} could not be converted. The other pages were saved.\n\n${reasons.join('\n')}\n`,
});
