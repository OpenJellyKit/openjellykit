import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'insert-blank-pdf-pages',
  category: 'pdf',
  title: 'Insert Blank Pages into a PDF',
  description:
    'Add blank pages to a PDF after every page, before or after chosen pages, or at the end to reach an even count for double-sided printing.',
  intro:
    'Printing double-sided and want every chapter to start on a right-hand page? Handing out slides with a page for notes after each one? Sending a file to a printer that needs a page count divisible by four? Pick where the blank pages go and how many, and this tool writes a new PDF with them in place.\n\nEach blank page takes the size and orientation of the page just before it, so a landscape spread is followed by a landscape blank. The original pages are not re-encoded: their text, images, links and bookmarks stay exactly as they were.',
  keywords: [
    'add empty page',
    'note pages',
    'duplex printing',
    'even page count',
    'booklet padding',
    'spacer page',
    'page for notes',
  ],
  related: [
    'pdf/duplicate-pdf-pages',
    'pdf/pdf-booklet',
    'pdf/merge-pdf',
    'pdf/remove-pdf-page-ranges',
    'pdf/interleave-pdf-scans',
  ],
  howItWorks: [
    'pdf-lib opens the PDF in your browser and counts its pages; nothing is uploaded.',
    'Your choice becomes a list of places: after every Nth page, after or before the pages you typed, or at the end until the count is a multiple of 2 or 4.',
    'At each place it adds empty pages sized like the page before them (the visible crop box, with the same rotation), then saves a new file. The original pages are copied byte for byte.',
  ],
  faq: [
    {
      q: 'How do I add a blank page before page 1?',
      a: 'Choose "Before chosen pages" and type 1. The blank page takes the size of the first page.',
    },
    {
      q: 'What does padding to an even count do?',
      a: 'It adds one blank page at the end if the PDF has an odd number of pages, so that the next document in a double-sided print job starts on a fresh sheet. The multiple of 4 option adds up to three, which booklet printing needs.',
    },
    {
      q: 'Are the blank pages really empty?',
      a: 'Yes. They have no content at all, not even a white rectangle, so they print as plain paper and add only a few hundred bytes to the file.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 500 MB are accepted, and the new PDF can have up to 10,000 pages. Password-protected PDFs need their password removed first.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Insert blank pages',
    intent: 'organize',
    relevance: 20,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
