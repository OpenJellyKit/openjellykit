import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/invert-pdf-colors', {
  style: 'Style',
  invert: 'Inverted',
  dark: 'Dark gray',
  warm: 'Warm night',
  custom: 'Custom',
  styleHelp:
    'Inverted is an exact negative, photos included. The other styles map every shade between two colors.',
  paper: 'Background color',
  ink: 'Text color',
  resolution: 'Resolution',
  dpi100: '100 DPI (smallest)',
  dpi150: '150 DPI (screen)',
  dpi200: '200 DPI (sharp)',
  quality: 'Image quality',
  action: 'Make dark version',
  dropTitle: 'Drop PDFs for night reading',
  dropHint: 'Each page is redrawn with a dark background and light text.',
  zipName: 'dark-pdfs.zip',
  reading: 'Reading the PDF',
  loading: 'Loading the PDF engine',
  pageOf: (page: number, pages: number) => `Recoloring page ${page} of ${pages}`,
  saving: 'Writing the new PDF',
  sameColors: 'Choose a background and a text color that differ.',
  sameColorsDetail: 'With the same color for both, every page would come out blank.',
});
