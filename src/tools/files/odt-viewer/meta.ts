import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'odt-viewer',
  category: 'files',
  title: 'ODT Viewer: Read OpenDocument Text',
  description:
    'Open an OpenDocument text file (.odt) without a word processor, read it with its headings, lists and tables, and save its text.',
  intro:
    'Someone sent you an .odt file and you have no LibreOffice to hand. Drop it here to read it in the browser: headings, paragraphs, bulleted and numbered lists, tables, links, footnotes and bold, italic or underlined text all come through. The title, author and dates stored in the file are listed beside it.\n\nThis is a reader, not an editor. Fonts, colours, page layout and images are not reproduced (each image is marked where it stands), so the result reads like the document rather than looking like a printout of it. Copy the text, or save it as a plain text or a simple HTML file. The document is unpacked on this device and never uploaded.',
  keywords: [
    'open odt',
    'odt to text',
    'odt to html',
    'opendocument',
    'libreoffice writer',
    'openoffice document',
    'view odt online',
    'without libreoffice',
    'extract text',
    'word processor file',
  ],
  related: [
    'files/docx-viewer',
    'files/epub-reader',
    'files/zip-browser',
    'files/file-inspector',
    'files/text-encoding-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'An .odt file is a zip package. The tool unpacks only the parts it needs: the document text (content.xml), its styles and its metadata.',
    'The text is read as XML. Headings, paragraphs, lists, tables, links and footnotes become plain HTML, and bold, italic, underline, strike-through, superscript and subscript are taken from the styles they use.',
    'The same walk writes a plain text version: list items get bullets or numbers, table cells are separated by tabs and footnotes are gathered at the end.',
    'The work runs in a background worker, so a long document does not freeze the page, and the HTML is sanitised again before it is shown.',
  ],
  faq: [
    {
      q: 'Will the document look exactly as it does in LibreOffice?',
      a: 'No. The structure and emphasis are kept, but fonts, sizes, colours, margins, page breaks, headers and footers are not. Images are not shown; a marker shows where each one was. For the original layout, open the file in a word processor.',
    },
    {
      q: 'Can it open password-protected documents?',
      a: 'No. An encrypted .odt is recognised and reported. Save a copy without a password in your word processor first.',
    },
    {
      q: 'What about .ods spreadsheets or .odp presentations?',
      a: 'This tool reads text documents (.odt). Other OpenDocument files are recognised and named so you know what you have, but not displayed.',
    },
    {
      q: 'How large a document can it open?',
      a: 'Files up to 100 MB, as long as the text part is under 48 MB once unpacked. Most of the size of a large .odt is usually its images, which are not read.',
    },
    {
      q: 'Is the document uploaded?',
      a: 'No. It is unpacked and read in your browser, on this device. Nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.oasis.opendocument.text'],
    minFiles: 1,
    maxFiles: 1,
    action: 'View document',
    intent: 'inspect',
    relevance: 90,
    bestFor: ['application/vnd.oasis.opendocument.text'],
  },
  produces: { kinds: ['text/plain', 'text/html'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 40 * 1024 * 1024 },
});
