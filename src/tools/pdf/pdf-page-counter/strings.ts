import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-page-counter', {
  filesTitle: 'PDFs',
  dropTitle: 'Drop PDFs here',
  dropHint: 'Add as many as you like. They are counted on your device, one after another.',
  clear: 'Clear',
  resultTitle: 'Page counts',
  emptyTitle: 'No PDFs yet',
  emptyHint: 'Add PDFs to count their pages and see what paper sizes they use.',
  counting: (done: number, total: number) =>
    `Counting ${formatNumber(done, 0)} of ${formatNumber(total, 0)}`,
  summary: (pages: number, files: number) =>
    `${pluralize(pages, 'page')} in ${pluralize(files, 'PDF')}`,
  summaryWithFailures: (pages: number, files: number, failed: number) =>
    `${pluralize(pages, 'page')} in ${pluralize(files, 'PDF')}; ${formatNumber(failed, 0)} could not be read`,
  noneRead: (failed: number) =>
    failed === 1
      ? 'The PDF could not be read'
      : `None of the ${formatNumber(failed, 0)} PDFs could be read`,
  totalPages: 'Total pages',
  pdfsCounted: 'PDFs counted',
  mostPages: 'Most pages',
  averagePages: 'Average per PDF',
  perFile: 'Per file',
  file: 'File',
  pages: 'Pages',
  sizes: 'Page sizes',
  notes: 'Notes',
  encrypted: 'Encrypted',
  sizeGroup: (count: number, size: string, orientation: 'portrait' | 'landscape' | 'square') =>
    `${formatNumber(count, 0)} × ${size} ${{ portrait: 'portrait', landscape: 'landscape', square: 'square' }[orientation]}`,
  customSize: (width: string, height: string) => `${width} × ${height} mm`,
  unreadable: 'Could not be read',
  encryptedNote:
    'Encrypted PDFs were counted without unlocking them: page counts and sizes are not encrypted.',
  download: 'Download CSV',
  csvName: 'pdf-page-counts.csv',
  csvError: 'Error',
  yes: 'yes',
  no: 'no',
  tableCut: (shown: number, total: number) =>
    `Listing ${formatNumber(shown, 0)} of ${formatNumber(total, 0)} files. The totals and the CSV cover all of them.`,
});
