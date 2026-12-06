import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-to-pdf',
  category: 'pdf',
  title: 'Text to PDF Converter',
  description:
    'Turn plain text into a PDF with real, selectable text: page size, margins, font, line spacing and page numbers.',
  intro:
    'Paste or type text, or open a .txt file, and get a PDF whose words can be selected, searched and copied, not a picture of them. Long lines wrap at the margins, long documents flow onto as many pages as they need, and a form feed character starts a new page.\n\nKeep line breaks exactly as typed, for poems, logs and code, or join them into paragraphs for text that was wrapped at a fixed width. The same page also writes Markdown and HTML as formatted documents. Everything happens in your browser.',
  keywords: [
    'txt to pdf',
    'convert text file',
    'notepad to pdf',
    'save text as pdf',
    'plain text document',
    'monospace',
    'page numbers',
    'selectable text',
  ],
  related: [
    'pdf/markdown-to-pdf',
    'pdf/html-to-pdf',
    'pdf/docx-to-pdf',
    'pdf/images-to-pdf',
    'pdf/merge-pdf',
    'pdf/pdf-to-text',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The text is broken into lines at spaces and after hyphens, measured with the real widths of the font, and placed on pages inside the margins you choose.',
    'Text is set in Liberation Sans, embedded in the PDF with only the characters used, so it covers Latin, Greek and Cyrillic. Monospace text uses the standard Courier font when every character allows it.',
    'For other scripts, add your own TTF or OTF font: characters the built-in font lacks are drawn with it. Characters no font has stop the conversion with a list of them, rather than vanishing.',
    'The PDF is written in a background worker with pdf-lib, then page 1 is drawn as a preview. The font is fetched once from this site and kept for offline use.',
  ],
  faq: [
    {
      q: 'Can I select and search the text in the PDF?',
      a: 'Yes. The PDF holds real text in an embedded font, so it can be selected, copied, searched and read aloud by a screen reader.',
    },
    {
      q: 'Does it work for Chinese, Japanese or Korean text?',
      a: 'Yes, if you add a font that has those characters, such as a Noto Sans CJK TTF or OTF file. The built-in font covers Latin, Greek and Cyrillic only. Arabic, Hebrew and Indic scripts are refused, because they need text shaping this tool does not do.',
    },
    {
      q: 'Why did some monospace lines come out in the proportional font?',
      a: 'The standard Courier font only has Western European characters. A line with any other character (a paragraph, when line breaks are joined) is set in Liberation Sans instead, so nothing is lost.',
    },
    {
      q: 'How long can the text be?',
      a: 'Up to 2 MB of text, and up to 2,000 pages. Long documents show their progress and can be cancelled.',
    },
    {
      q: 'Is my text uploaded?',
      a: 'No. The text never leaves your browser. The only downloads are the font and the preview renderer, both from this site, the first time you make a PDF.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown', 'text/html'],
    maxFiles: 1,
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 45,
    bestFor: ['text/plain'],
    text: ['markdown', 'html'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxTextBytes: 2_000_000, maxInputBytes: 50 * 1024 * 1024 },
});
