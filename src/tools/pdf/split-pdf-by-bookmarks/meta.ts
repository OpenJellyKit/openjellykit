import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'split-pdf-by-bookmarks',
  category: 'pdf',
  title: 'Split PDF by Bookmarks',
  description:
    'Split a PDF into one file per bookmark, such as one per chapter, with each file named after its bookmark title.',
  intro:
    'Long reports, manuals and books usually carry an outline: the bookmarks a PDF reader lists in its side panel. This tool uses that outline to cut the document at each chapter, and names every file after its bookmark, numbered in reading order.\n\nChoose level 1 for the top-level chapters, or a deeper level to split at the sections nested inside them too. Pages are copied without re-encoding, so text stays selectable and images keep their quality.',
  keywords: [
    'split pdf by chapter',
    'pdf outline',
    'split by table of contents',
    'separate chapters',
    'pdf sections',
    'extract chapters',
    'ebook chapters',
    'manual sections',
  ],
  related: ['pdf/split-pdf', 'pdf/split-pdf-by-size', 'pdf/merge-pdf', 'pdf/extract-pdf-pages'],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened in your browser and its outline is read: each bookmark’s title, how deeply it is nested and the page it opens.',
    'Bookmarks at the chosen level or above become starting points, in page order. Each file runs from its bookmark’s page to the page before the next one.',
    'The pages of each section are copied into a new PDF, titled after the bookmark, and the files are offered together as a zip.',
  ],
  faq: [
    {
      q: 'What if my PDF has no bookmarks?',
      a: 'The tool says so and stops. Many scanned and exported files have no outline at all; split those by page range instead.',
    },
    {
      q: 'What happens to pages before the first bookmark, such as a cover?',
      a: 'By default they become a file of their own, numbered 00. Turn off the option to leave them out.',
    },
    {
      q: 'Some of my bookmarks were ignored. Why?',
      a: 'A bookmark that opens a web address or another file does not point at a page of this PDF, so it cannot mark where a section starts. When several bookmarks open the same page, the first one in the outline names the file.',
    },
    {
      q: 'Do the new files keep the bookmarks inside each chapter?',
      a: 'No. Each file holds its pages exactly as they were, with links between pages of the same file still working, but without an outline of its own.',
    },
    {
      q: 'Are there limits?',
      a: 'The PDF can be up to 1 GB, with up to 20,000 bookmarks. Password-protected and encrypted PDFs are refused with a message.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Split by bookmarks',
    intent: 'organize',
    relevance: 25,
    boostWhen: ['hasOutline'],
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 150 * 1024 * 1024 },
});
