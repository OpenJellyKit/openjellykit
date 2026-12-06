import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/rasterize-pdf', {
  resolution: 'Resolution',
  dpi100: '100 DPI (smallest)',
  dpi150: '150 DPI (screen)',
  dpi200: '200 DPI (sharp)',
  dpi300: '300 DPI (print)',
  quality: 'Image quality',
  qualityHelp: 'Lower is smaller; below 60 text starts to blur.',
  action: 'Flatten to images',
  dropTitle: 'Drop PDFs to flatten',
  dropHint: 'Every page becomes one picture; nothing stays selectable.',
  zipName: 'flattened-pdfs.zip',
  loading: 'Loading the PDF engine',
  pageOf: (page: number, pages: number) => `Drawing page ${page} of ${pages}`,
  saving: 'Writing the new PDF',
});
