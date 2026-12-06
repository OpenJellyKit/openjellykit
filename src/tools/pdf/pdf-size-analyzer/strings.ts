import { formatBytes, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-size-analyzer', {
  dropTitle: 'Drop a PDF here',
  dropHint: 'See which parts of it take up the space.',
  resultTitle: 'Where the bytes go',
  emptyHint: 'Open a PDF to see how much of it is images, fonts, page content and the rest.',
  reading: 'Reading PDF',
  analyzing: 'Measuring every object',

  images: 'Images',
  fonts: 'Fonts',
  content: 'Page content',
  forms: 'Reused drawings',
  attachments: 'Attached files',
  metadata: 'XMP metadata',
  otherStreams: 'Other data',
  structure: 'Structure and index',

  fileSize: 'File size',
  pages: 'Pages',
  imageCount: (count: number) => pluralize(count, 'image'),
  fontCount: (count: number) => pluralize(count, 'embedded font'),
  pageCount: (count: number) => pluralize(count, 'page'),

  breakdownTitle: 'By kind',
  kind: 'Kind',
  objects: 'Objects',
  size: 'Size',
  share: 'Share',
  largestTitle: 'Largest objects',
  detail: 'Details',
  usedOn: 'Pages',
  noPages: '—',
  pageRange: (first: number, last: number) => `${first}–${last}`,
  listSeparator: ', ',
  morePages: (list: string, more: number) => `${list} and ${more} more`,

  summary: (total: number, kind: string, percent: string) =>
    `${formatBytes(total)} in all. Largest share: ${kind}, ${percent}.`,
  imageDetail: (width: number, height: number, encoding: string) =>
    `${width} × ${height} px, ${encoding}`,
  uncompressedEncoding: 'not compressed',
  fontDetail: (name: string) => name,
  unnamedFont: 'Unnamed font',
  formDetail: 'Drawing reused across the document',
  attachmentDetail: (name: string) => name,
  pageContent: (page: number) => `Drawing instructions for page ${page}`,
  moreObjects: (shown: number, total: number) =>
    `The ${shown} largest of ${total} stored objects are listed.`,

  structureNote:
    'Structure and index is everything outside the objects listed: page and font descriptions, the table that locates each object, and space left by earlier edits.',
  tipImages:
    'Images are most of this file. Lowering their resolution or quality is what would shrink it most.',
  tipFonts:
    'Fonts take a large share. Fonts embedded in full, rather than only the characters used, are a common cause.',
  tipAttachments:
    'Files attached to the PDF take a large share. Saving them separately and removing them would shrink it.',
  tipContent:
    'Page content takes a large share, which usually means detailed vector drawings, such as maps, charts or scanned pages traced as shapes.',
  tipStructure:
    'The structure takes a large share. Saving the PDF again with a modern writer usually packs it far tighter.',
  uncompressed: (count: number, bytes: number) =>
    `${pluralize(count, 'object')} totalling ${formatBytes(bytes)} ${count === 1 ? 'is' : 'are'} stored without compression.`,
});
