import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'epub-to-text',
  category: 'text',
  title: 'EPUB to Text',
  description:
    'Extract the readable text of a DRM-free EPUB book in reading order, as plain text or Markdown, in one file or one file per chapter.',
  intro:
    'Get the words out of an e-book: for quoting, searching, reading on a device that does not open EPUB, or feeding into another tool. Chapters come out in reading order, with headings, paragraphs, lists and block quotes kept as plain-text structure or as Markdown with emphasis.\n\nChoose one file for the whole book or one file per chapter. The book is unpacked in your browser and never uploaded. Only DRM-free books can be read; a protected book is reported as such.',
  keywords: [
    'ebook to text',
    'epub to txt',
    'epub to markdown',
    'extract text from ebook',
    'epub converter',
    'ebook reader',
    'e-book',
    'chapters',
    'book text',
  ],
  related: [
    'text/word-counter',
    'text/reading-time-calculator',
    'text/html-to-markdown',
    'text/markdown-preview',
    'files/zip-extractor',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The book is a zip archive. Its container file points to the package file, which lists the chapters in reading order; only those documents are unpacked, never the images or fonts.',
    'Each chapter’s XHTML is read by a forgiving parser, so sloppy markup does not lose a chapter. Scripts, styles, print page-number markers and ruby readings are left out.',
    'Headings, paragraphs, lists, block quotes, line breaks, code and rules are kept. In Markdown, italic and bold text are marked and punctuation that Markdown would misread is escaped.',
    'Pages with no text, such as a cover picture, are skipped. Images themselves are not carried over.',
  ],
  faq: [
    {
      q: 'Can it open Kindle or DRM-protected books?',
      a: 'No. It reads EPUB files without DRM. If a book’s chapters are encrypted, the tool says so rather than producing garbage. Kindle formats such as AZW and MOBI are not EPUB.',
    },
    {
      q: 'Where are the chapter titles taken from?',
      a: 'From the first heading in each chapter, or the chapter’s own title when it has no heading. They name the files when you choose one file per chapter.',
    },
    {
      q: 'How large a book can it handle?',
      a: 'Books up to 300 MB, which covers heavily illustrated ones, since only the text documents are unpacked. The text of one book may be up to 256 MB once unpacked.',
    },
    {
      q: 'Are footnotes and tables kept?',
      a: 'Their text is. Footnotes appear where the book places them, and each table row becomes one line with its cells separated by tabs (or by a vertical bar in Markdown).',
    },
  ],
  accepts: {
    kinds: ['application/epub+zip'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Extract text',
    intent: 'extract',
    relevance: 55,
    bestFor: ['application/epub+zip'],
  },
  produces: { kinds: ['text/plain', 'text/markdown'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
