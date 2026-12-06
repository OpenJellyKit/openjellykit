import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'docx-viewer',
  category: 'files',
  title: 'Word Document Viewer and Printer',
  description:
    'Open a Word .docx document in your browser to read it page by page and print it, without uploading it or installing a word processor.',
  intro:
    'Open a .docx file and read it as pages, with its styles, tables, pictures, headers and footers, then print it from the browser’s own print dialog, or save it as a PDF where that dialog offers it. The pages are shown as white paper with the document’s own colours, in the dark theme too. The file is read in this browser and is never uploaded.\n\nThe pages are an approximation of what a word processor shows. Fonts this device does not have are replaced with similar ones, so lines can wrap differently and page breaks can move. Comments, the history of tracked changes, charts, SmartArt and embedded objects are not shown, macros never run, and older .doc files cannot be opened.',
  keywords: [
    'docx reader',
    'open docx file',
    'view word file',
    'print docx',
    'docx preview',
    'read word document without word',
    'docx opener',
    'word file viewer',
  ],
  related: [
    'pdf/docx-to-pdf',
    'text/docx-to-markdown',
    'files/zip-browser',
    'files/file-type-detector',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The file is checked first. An empty file, an old .doc, a spreadsheet, a damaged file or a zip that is not a Word document is refused with the reason, and so is one that would unpack to more than 250 MB.',
    'It is unpacked in a background worker, then laid out as pages in this tab. Pictures and embedded fonts come from inside the file; nothing is fetched from anywhere else.',
    'Links are shown, and open in a new tab only when you choose one. A link that is not a web or email address is disabled, and anything the document links to outside the file, such as a picture or a template, is not loaded.',
    'Print hides everything on the page but the document and asks for one sheet per page, at the paper size of the document’s first page.',
  ],
  faq: [
    {
      q: 'Why do the pages differ from what my word processor shows?',
      a: 'This viewer lays the text out itself, with the fonts this device has. A missing font is replaced, so lines can wrap differently. With “As last saved”, pages break where the word processor last broke them when it saved the file; a file saved by other programs may not record that, and then a page ends only at a manual page or section break and can run long.',
    },
    {
      q: 'Can it open an old .doc file?',
      a: 'No. Word 97-2003 .doc files use a different, binary format that this tool cannot read, and it says so when you choose one. Open the file in your word processor and save it as .docx first. Password-protected documents cannot be opened either.',
    },
    {
      q: 'How large a document can it open?',
      a: 'Files up to 50 MB that unpack to at most 250 MB, in at most 4,000 parts, with up to 25 MB of text markup. A long document can take a while to lay out; the page says what it is doing, and Cancel stops it after the current step.',
    },
    {
      q: 'Is it safe to open a document from someone I do not trust?',
      a: 'The file never leaves your device. Macros never run, embedded web pages are not shown, links only open when you choose them and only if they are web or email addresses, and nothing the document links to outside the file is loaded.',
    },
    {
      q: 'How do I save the document as a PDF?',
      a: 'Choose Print, then pick the save-as-PDF destination in your browser’s print dialog, where it offers one. The PDF shows the same pages as the viewer, so the same approximation applies.',
    },
  ],
  accepts: {
    kinds: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    maxFiles: 1,
    action: 'View and print',
    intent: 'inspect',
    relevance: 85,
    bestFor: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  },
  limits: { maxInputBytes: 50 * 1024 * 1024, maxFiles: 1 },
});
