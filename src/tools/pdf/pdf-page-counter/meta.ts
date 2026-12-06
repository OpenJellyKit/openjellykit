import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-page-counter',
  category: 'pdf',
  title: 'PDF Page Counter',
  description:
    'Count the pages in one PDF or hundreds at once, with each file’s paper sizes and orientation and a CSV of the totals.',
  intro:
    'Print shops quote per page, scanning projects are billed per page, and archives need to know how much they hold. Opening every file to read its page count does not scale. Drop in a single PDF or a whole folder’s worth and this tool counts them one after another, adds up the total, and lists each file with a summary of its sheets: “12 × A4 portrait, 1 × A4 landscape”.\n\nNothing is rendered, so even long documents are counted quickly, and encrypted PDFs can usually be counted without their password because page counts and sizes are not encrypted. Download the results as a CSV for a spreadsheet or an invoice.',
  keywords: [
    'how many pages',
    'count pdf pages',
    'number of pages',
    'batch page count',
    'bulk pdf page count',
    'print quote pages',
    'pdf page total',
  ],
  related: ['pdf/pdf-page-dimensions', 'pdf/pdf-word-counter', 'pdf/merge-pdf', 'pdf/split-pdf'],
  flags: { needsWorker: true },
  howItWorks: [
    'Each file is read by pdf-lib in a background worker, one at a time, so the page stays responsive however many you add. Only the page tree is examined; nothing is drawn.',
    'Each page’s displayed size (its crop box, turned by its rotation) is matched against ISO A, B and C, US, ANSI, JIS and slide sizes within 2 mm; other sizes are given in millimetres.',
    'Encrypted files are read without unlocking them where their page list is stored in the open, which is most of the time, and marked as encrypted in the results.',
  ],
  faq: [
    {
      q: 'How many files can I count at once?',
      a: 'Up to 500 at a time, each up to 300 MB. They are counted one after another as they arrive. The on-screen table lists the first 500 files; the totals and the CSV include every one.',
    },
    {
      q: 'Can it count a password-protected PDF?',
      a: 'Usually, yes. Encryption protects a PDF’s text and images, not its list of pages. Some files store that list inside encrypted data; those are reported as unreadable rather than guessed at.',
    },
    {
      q: 'Why is a file reported as unreadable?',
      a: 'It is damaged, is not really a PDF, has no pages, or keeps its page list inside encrypted data. The message next to the file says which.',
    },
    {
      q: 'What does the CSV contain?',
      a: 'One row per file with its name, page count, page sizes, whether it is encrypted, and the error for files that could not be read. A file name that a spreadsheet would treat as a formula is prefixed with an apostrophe.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Count pages',
    intent: 'inspect',
    relevance: 40,
    prefersMany: true,
  },
  limits: { maxInputBytes: 300 * 1024 * 1024, maxFiles: 500, warnBytes: 100 * 1024 * 1024 },
});
