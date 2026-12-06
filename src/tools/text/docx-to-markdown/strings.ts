import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/docx-to-markdown', {
  format: 'Convert to',
  markdown: 'Markdown',
  html: 'Clean HTML',
  images: 'Pictures',
  separate: 'Separate files',
  omit: 'Leave out',
  imagesHelp:
    'Separate files are saved in a folder next to the document, and the document links to them.',
  headingStyle: 'Headings',
  atx: '# Hash',
  setext: 'Underline',
  gfm: 'GitHub Flavored Markdown',
  gfmHelp: 'Pipe tables and ~~strikethrough~~. Off keeps tables as HTML.',
  action: 'Convert',
  dropTitle: 'Drop Word documents here',
  dropHint: '.docx files, converted one by one in your browser',
  zipName: 'converted-documents.zip',
  reading: 'Reading the document',
  loading: 'Loading the converter',
  converting: 'Converting',
  legacyDoc:
    'This is an older Word .doc file, or a password-protected document. Open it in Word or LibreOffice, save it as .docx without a password, then try again.',
  notDocx: 'This file is not a Word .docx document.',
  unreadable:
    'This .docx file could not be read. It may be damaged or only partly downloaded. Try opening it in Word and saving it again.',
  empty: 'This document has no text or pictures to convert.',
  untitled: 'Document',
});
