import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-to-webp', {
  resolution: 'Resolution',
  dpi72: '72 DPI (small, screen size)',
  dpi144: '144 DPI (sharp on screens)',
  dpi300: '300 DPI (print)',
  quality: 'WebP quality',
  fallback: 'Save PNG instead if this browser cannot write WebP',
  fallbackHelp:
    'Some browsers, including Safari, can show WebP but not create it. With this on, pages are saved as PNG there.',
  action: 'Convert to WebP',
  dropTitle: 'Drop PDFs here',
  loadingEngine: 'Loading PDF engine',
  pageOf: (number: number, total: number) => `Page ${number} of ${total}`,
  noCanvas: 'This browser could not create a drawing surface.',
  cannotWriteWebp: 'This browser cannot save WebP images.',
  noWebpHere:
    'WebP cannot be written in this browser, so pages are saved as PNG while “Save PNG instead” is on.',
  cannotWriteWebpHelp:
    'Turn on “Save PNG instead”, open this page in Chrome, Edge or Firefox, or use PDF to PNG.',
  pageTooLarge: (page: number) => `Page ${page} is too large to render at that resolution.`,
  pageTooLargeDetail: (width: number, height: number) =>
    `It would be ${width} × ${height} pixels. Choose a lower DPI.`,
});
