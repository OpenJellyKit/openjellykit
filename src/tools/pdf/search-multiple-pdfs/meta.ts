import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'search-multiple-pdfs',
  category: 'pdf',
  title: 'Search Text Across Multiple PDFs',
  description:
    'Search many PDFs at once for a word, a phrase or a regular expression, and see every match in context with its file and page number.',
  intro:
    'Looking for the contract that mentions a clause, the paper that cites an author, or every invoice with a certain reference? Drop a folder’s worth of PDFs here and type what you are looking for. Every file is searched together, and each match is shown with the words around it, the file it is in and the page it is on.\n\nSearch for plain text, with or without matching case and whole words, or switch to a regular expression for patterns such as dates and reference numbers. The results update as you type and can be downloaded as a CSV.',
  keywords: [
    'find in pdfs',
    'search inside pdf files',
    'grep pdf',
    'full text search',
    'batch search',
    'keyword finder',
    'regex',
    'find phrase',
  ],
  related: [
    'pdf/pdf-to-text',
    'pdf/pdf-word-counter',
    'pdf/pdf-annotations-exporter',
    'pdf/ocr-pdf',
    'code/regex-tester',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, reads the text layer of each PDF in your browser, one file after another. Nothing is uploaded.',
    'Each page’s text is kept as one line: line breaks become spaces and words hyphenated at a line end are joined, so a phrase that wraps is still found.',
    'Every search runs in a background worker, so the page stays responsive, and a pattern that runs for more than ten seconds is stopped.',
    'Up to 5,000 matches are kept with 60 characters of context on each side, the first 500 are shown, and up to 100,000 are counted.',
  ],
  faq: [
    {
      q: 'Why are some of my PDFs not found by any search?',
      a: 'They have no text layer. Scanned documents store each page as a picture, so there are no words to search. The file list marks them as having no text layer; run them through OCR first.',
    },
    {
      q: 'Can I jump to the page of a match?',
      a: 'Each match shows its page number. Open the PDF in your reader and go to that page; the context around the match helps you spot it.',
    },
    {
      q: 'How many files can I search?',
      a: 'Up to 300 PDFs and 2 GB in all at once, with up to 64 million characters of text between them. Files over 200 MB each are taken, with a warning that reading them may be slow.',
    },
    {
      q: 'Are my searches or files stored?',
      a: 'No. The text stays in this tab’s memory while you search and is gone when you close it or press Clear.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Search inside',
    intent: 'inspect',
    relevance: 45,
    demoteWhen: ['encrypted'],
    prefersMany: true,
  },
  limits: {
    maxInputBytes: 500 * 1024 * 1024,
    maxFiles: 300,
    maxTotalBytes: 2 * 1024 * 1024 * 1024,
    warnBytes: 200 * 1024 * 1024,
  },
});
