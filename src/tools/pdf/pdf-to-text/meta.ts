import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-text',
  category: 'pdf',
  title: 'PDF to Text',
  description:
    'Extract the text layer of a PDF into a plain .txt file, page by page, in the file’s order or rebuilt from positions.',
  intro:
    'Get the words out of a PDF so you can search them, quote them, feed them to another program or read them on a device that struggles with PDFs. Each PDF becomes one UTF-8 text file, with a marker, a form feed or a blank line between pages.\n\nBy default the text comes out in the order the file stores it, which is what copying from a PDF reader gives and usually follows columns. If that comes out jumbled, switch to rebuilding lines from where each word sits on the page. Scanned pages contain pictures of text rather than text, so they have nothing to extract; this tool tells you when that is the case.',
  keywords: [
    'extract text from pdf',
    'pdf to txt',
    'copy text from pdf',
    'pdf text layer',
    'pdf plain text',
    'pdftotext',
    'get words out of pdf',
  ],
  related: [
    'pdf/pdf-to-html',
    'pdf/pdf-word-counter',
    'image/image-to-text',
    'pdf/pdf-to-images',
    'text/word-counter',
  ],
  flags: { heavy: true },
  howItWorks: [
    'pdf.js, loaded from this site on first use, reads each page’s text layer: every string the page draws, with its position and size.',
    'In file order the strings are joined as stored, with a line break wherever pdf.js sees a line end. Rebuilt from positions, strings on the same baseline form a line, lines run top to bottom, and wider gaps become spaces.',
    'Pages are joined with the separator you choose and saved as UTF-8 text. Nothing is uploaded.',
  ],
  faq: [
    {
      q: 'Why is there no text from my scanned PDF?',
      a: 'A scanner stores each page as a picture. There are no letters in the file to extract, only pixels. Convert the pages to images and use Image to Text, which recognises English print.',
    },
    {
      q: 'Why do some words run together or split apart?',
      a: 'A PDF stores where to draw characters, not where words begin. Spaces are inferred from the gaps between strings, which works for ordinary documents but can go wrong with tight letter spacing or unusual fonts.',
    },
    {
      q: 'Which reading order should I use?',
      a: 'Keep the file’s order for most documents, including those with columns. Switch to rebuilding from positions when lines come out in a strange order, for example in files assembled by design software.',
    },
    {
      q: 'Does it keep tables and formatting?',
      a: 'No. The result is plain text: no fonts, tables or images. Cells of a table come out as words on a line. For headings and paragraphs, try PDF to HTML.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Extract text',
    intent: 'extract',
    relevance: 70,
    demoteWhen: ['encrypted', 'scanned'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxInputBytes: 500 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
