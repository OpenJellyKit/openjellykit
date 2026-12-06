import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'split-pdf-spreads',
  category: 'pdf',
  title: 'Split PDF Spreads into Single Pages',
  description:
    'Cut scanned two-page spreads down the middle into separate left and right pages, in left-to-right or right-to-left order.',
  intro:
    'A book or magazine scanned open on the glass gives one wide page for every two real pages. This tool cuts each of those spreads at the fold, so the PDF reads one page at a time on a phone, an e-reader or in print.\n\nPages that are not wider than they are tall, such as a cover, are left whole. Move the cut if the fold is off centre, and choose right page first for books read right to left. Nothing is re-rendered: each half shows the original scan, at its full resolution.',
  keywords: [
    'split scanned book',
    'two pages per sheet',
    'cut pdf in half',
    'split double page',
    'separate facing pages',
    'book scan',
    'manga',
    'divide landscape pages',
  ],
  related: ['pdf/crop-pdf', 'pdf/split-pdf', 'pdf/rotate-pdf', 'pdf/pdf-n-up'],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened in your browser and each page’s visible area and rotation are read.',
    'Every spread is copied twice. One copy gets a crop box covering the part left of the cut, the other the part right of it; left and right are as a reader shows the page, even on a page stored turned.',
    'The halves are put in reading order, left first or right first, and saved as a single new PDF.',
  ],
  faq: [
    {
      q: 'Does cutting reduce the quality of my scan?',
      a: 'No. The scan is not redrawn or compressed again. Each half is the same page with a crop box that shows only its side, so the resolution is exactly what you scanned.',
    },
    {
      q: 'Why is the new file about the same size as the old one?',
      a: 'Both halves point at the same scanned image, and each shows its own part. The hidden half is still in the file, so the file does not grow, but it does not shrink either.',
    },
    {
      q: 'My cover and back page were left whole. Is that right?',
      a: 'Yes. With “Wider than tall”, only pages wider than they are tall are cut, which leaves single pages such as covers alone. Choose “Every page” to cut them all.',
    },
    {
      q: 'The fold is not in the middle of my scans. What can I do?',
      a: 'Move the cut, from 10% to 90% of the width. The same position is used on every spread, so it works best when the book sat in the same place for each scan.',
    },
    {
      q: 'Are there limits?',
      a: 'Each PDF can be up to 500 MB, with up to 20 files at once. Password-protected and encrypted PDFs are refused with a message.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Split two-page spreads',
    intent: 'organize',
    relevance: 20,
    boostWhen: ['landscape'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 20 },
});
