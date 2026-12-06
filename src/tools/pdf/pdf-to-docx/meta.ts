import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-to-docx',
  category: 'pdf',
  title: 'PDF to Word Converter',
  description:
    'Convert a PDF into an editable Word document (.docx) with flowing paragraphs, headings, bold, italic, lists and images, in your browser.',
  intro:
    'When the words in a PDF need editing, retyping them is slow and copying from a reader breaks every line. This tool reads the text the PDF draws, joins lines back into paragraphs, closes up words split by a hyphen at a line end, and writes a .docx that Word and other word processors open as ordinary, editable text. Larger text becomes Word headings, bold and italic follow the fonts, bullets become a list, and pictures sit where they appeared.\n\nIt is a best-effort conversion of text and simple structure, not a copy of the page. Tables, forms, footnotes, text boxes and exact positions do not survive; two-column pages are read one column after the other. A scanned PDF has no text to convert: make it searchable with OCR first.',
  keywords: [
    'pdf to docx',
    'edit pdf in word',
    'pdf to editable text',
    'pdf to doc',
    'convert pdf for editing',
    'pdf to word document',
    'reuse pdf text',
  ],
  related: [
    'pdf/ocr-pdf',
    'pdf/pdf-to-text',
    'pdf/pdf-to-html',
    'pdf/pdf-to-markdown',
    'pdf/extract-pdf-images',
    'pdf/docx-to-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'pdf.js, loaded from this site on the first conversion, reads every string each page draws, with its position, size and font name, and finds the images the page paints.',
    'Strings on one baseline become lines. Lines of a similar size close together become a paragraph; a wider gap, a short line ending a sentence, an indent or a bullet starts a new one. A page with two clear columns is read left column first.',
    'The size most of the text is set in counts as body text. Short blocks at least 15% larger become Heading 1, 2 or 3, consistently across the document. Fonts named bold or italic give bold and italic text.',
    'The docx library, loaded when you convert, writes the Word file in your browser. Characters Word cannot store are removed; every other character, accents and right-to-left scripts included, is kept.',
  ],
  faq: [
    {
      q: 'Why does the Word document not look exactly like the PDF?',
      a: 'The tool rebuilds the text and its simple structure, not the page. Text flows in ordinary paragraphs so you can edit it; tables become paragraphs, text boxes and footnotes fall into the flow, and fonts and spacing follow Word defaults. Page numbers at the top or bottom of a page are left out.',
    },
    {
      q: 'Does it work on scanned PDFs?',
      a: 'No. A scan stores pictures of pages with no text in them, and the tool says so instead of writing an empty document. Run the PDF through OCR first to give it a text layer, then convert it. With images included, pages that are only pictures inside an otherwise normal PDF are listed in a short notes file.',
    },
    {
      q: 'Are images included?',
      a: 'Yes, by default: each picture is placed between the paragraphs where it appeared, scaled to fit the page. Up to 400 images and 120 MB of them are kept per document; any left out are counted in a notes file. Vector drawings and charts made of lines are not images and are not carried over. A picture drawn turned relative to the text around it is placed unturned and may come out stretched.',
    },
    {
      q: 'How large a PDF can it convert?',
      a: 'Files up to 200 MB and up to 2,000 pages. Very long or image-heavy documents take a while; progress is shown page by page and you can cancel at any time.',
    },
    {
      q: 'What about password-protected or damaged files?',
      a: 'A PDF that needs a password to open is refused with a message; remove the password first. A damaged file, or one that is not really a PDF, ends with a plain message instead of a broken document.',
    },
    {
      q: 'Is my document uploaded?',
      a: 'No. The PDF is read and the Word file is written inside your browser. After the PDF engine has loaded once, the tool also works offline.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Convert to Word',
    intent: 'convert',
    relevance: 80,
    bestFor: ['application/pdf'],
    demoteWhen: ['encrypted', 'scanned'],
  },
  produces: {
    kinds: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
    ],
  },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
