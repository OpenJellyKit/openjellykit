import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-word-counter',
  category: 'pdf',
  title: 'PDF Word & Character Counter',
  description:
    'Count the words and characters in a PDF, in total and page by page, with an estimated reading time at the reading speed you set.',
  intro:
    'Translators quote by the word, editors and journals set limits on it, and students need to know whether an essay exported to PDF is still inside the range. This tool reads the text layer of a PDF and counts words and characters on every page, then adds them up and estimates how long the document takes to read at a speed you set.\n\nWords are found with the browser’s language-aware word breaking, so accented letters, non-Latin scripts and emoji are handled properly. A word split by a hyphen at a line end counts once. Scanned pages contain pictures rather than text and count as empty; the report says how many there were.',
  keywords: [
    'count words in pdf',
    'pdf character count',
    'pdf reading time',
    'words per page',
    'pdf length',
    'translation word count',
    'essay word count pdf',
  ],
  related: [
    'text/word-counter',
    'text/text-analyzer',
    'pdf/pdf-to-text',
    'pdf/pdf-page-counter',
    'image/image-to-text',
  ],
  flags: { heavy: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, reads the text each page draws, in the order the file stores it.',
    'Line breaks count as spaces, and a word broken by a hyphen at the end of a line is joined back together before counting.',
    'Words come from the browser’s word segmenter, which knows where words end in languages written without spaces; characters are counted as people see them, so an emoji or an accented letter is one.',
    'Reading time is the word count divided by your reading speed. Changing the speed reuses the counts instead of reading the PDF again.',
  ],
  faq: [
    {
      q: 'Why does the count differ slightly from my word processor?',
      a: 'Every program draws word boundaries a little differently, for example around hyphens, numbers and slashes. Headers, footers and page numbers in the PDF are counted too, because they are part of its text.',
    },
    {
      q: 'Why does my PDF show no words?',
      a: 'It has no text layer. Scanned documents and some exports store each page as a picture. Convert the pages to images and run them through Image to Text first.',
    },
    {
      q: 'What reading speed should I use?',
      a: 'Adults read ordinary prose at roughly 200 to 300 words per minute; 230 is the default. Use a lower figure for technical material or a second language.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 500 MB are accepted, and the totals cover every page however long the document is. The per-page table lists the first 500 pages.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Count words',
    intent: 'inspect',
    relevance: 40,
    demoteWhen: ['encrypted', 'scanned'],
  },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
