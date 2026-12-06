import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'docx-to-pdf',
  category: 'pdf',
  title: 'Word to PDF Converter',
  description:
    'Convert Word .docx files to PDFs with selectable text, keeping headings, lists, tables, images, links and bold or italic text.',
  intro:
    'Drop one or more Word documents and get a PDF of each, made in your browser without Word or an upload. The content comes across: headings (which also become bookmarks), paragraphs, bulleted and numbered lists, tables, pictures, links, and bold, italic and struck-through text, set in a clean document layout with page numbers.\n\nThis is a content conversion, not a print of the page as Word draws it. Exact fonts, colours, columns, text boxes, headers and footers, footnote placement and tracked changes are not kept, and page breaks fall where the new layout puts them. When the layout matters exactly, export to PDF from Word itself.',
  keywords: [
    'word to pdf',
    'convert docx',
    'doc to pdf',
    'microsoft word',
    'save word as pdf',
    'document converter',
    'offline converter',
  ],
  related: [
    'pdf/text-to-pdf',
    'pdf/markdown-to-pdf',
    'pdf/html-to-pdf',
    'pdf/merge-pdf',
    'pdf/images-to-pdf',
    'pdf/pdf-to-text',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The document is read with mammoth, which turns Word’s structure (headings, lists, tables, emphasis, links and pictures) into clean HTML in your browser.',
    'That structure is laid out on the page size and margins you choose, with headings kept with the text that follows them and table headers repeated on each page.',
    'Text is embedded in Liberation Sans, so it is selectable and searchable, and covers Latin, Greek and Cyrillic. The PDF is written in a background worker.',
  ],
  faq: [
    {
      q: 'Will the PDF look exactly like my Word document?',
      a: 'No. The text, structure, tables and pictures are kept, but Word’s exact fonts, spacing, colours, columns, text boxes, headers, footers and page breaks are not. For an exact copy, use Save as PDF in Word.',
    },
    {
      q: 'Can it convert old .doc files?',
      a: 'No, only .docx. Open a .doc file in Word, LibreOffice or Google Docs and save it as .docx first. Password-protected documents must be unlocked first too.',
    },
    {
      q: 'Why are some pictures missing?',
      a: 'Drawings stored as EMF or WMF, the Windows vector formats used for some charts and clip art, cannot be drawn by a browser and are left out. The file list says how many a document has before you convert it.',
    },
    {
      q: 'Which languages work?',
      a: 'Text in Latin, Greek and Cyrillic scripts. A document with characters outside them, such as Chinese, is refused with a list of the characters; for those, copy the text into the Text to PDF tool, where you can add a font. Right-to-left and Indic scripts are not supported.',
    },
    {
      q: 'Are my documents uploaded?',
      a: 'No. Each document is read and converted in your browser and never leaves your device.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    action: 'Convert to PDF',
    intent: 'convert',
    relevance: 90,
    bestFor: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, maxFiles: 50 },
});
