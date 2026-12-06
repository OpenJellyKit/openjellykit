import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rotate-pdf',
  category: 'pdf',
  title: 'Rotate PDF',
  description:
    'Turn all or chosen pages of one or more PDFs by 90 or 180 degrees, losslessly and for good, so every reader shows them the same way.',
  intro:
    'Fix a scan that came out sideways or a landscape table that reads upside down. Choose a quarter turn either way or a half turn, then apply it to every page, to odd or even pages, or to the pages you list. Several PDFs can be turned at once with the same settings.\n\nThe turn is saved in the file itself, so it shows the same way in every reader and printer. Only each page’s rotation setting changes: nothing is redrawn or recompressed, text stays selectable, and the rest of the file, bookmarks and forms included, is kept as it was.',
  keywords: [
    'turn pdf',
    'sideways pdf',
    'upside down',
    'landscape',
    'portrait',
    'flip pdf',
    'fix orientation',
    'rotate pages',
  ],
  related: [
    'pdf/extract-pdf-pages',
    'pdf/interleave-pdf-scans',
    'pdf/merge-pdf',
    'pdf/split-pdf',
    'pdf/reverse-pdf-pages',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'Every chosen page gets its rotation setting increased by the turn you picked, so a page already turned 90 degrees and turned again ends at 180.',
    'The file is saved with everything else untouched. Several files come back together as a zip.',
  ],
  faq: [
    {
      q: 'Is the rotation permanent, or only for viewing?',
      a: 'Permanent. It is written into the PDF, unlike the rotate button in a viewer, which forgets the turn when you close the file.',
    },
    {
      q: 'Does rotating reduce quality?',
      a: 'No. The page content is not touched at all; only the page’s rotation setting changes, so you can turn it back at any time with nothing lost.',
    },
    {
      q: 'Can I turn only the pages that are wrong?',
      a: 'Yes. Choose a typed list and enter their numbers, such as "3, 7-9". If every other page of a two-sided scan is upside down, choose odd or even with a half turn.',
    },
    {
      q: 'How many files, and how large?',
      a: 'Each PDF can be up to 500 MB, and the same settings apply to every file you add. A page number that does not exist in one of the files stops only that file, with a message.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Rotate',
    intent: 'edit',
    relevance: 70,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 50 },
});
