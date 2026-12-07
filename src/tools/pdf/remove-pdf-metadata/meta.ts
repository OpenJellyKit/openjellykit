import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-pdf-metadata',
  category: 'pdf',
  title: 'Remove PDF Metadata',
  description:
    'Strip the author, software, dates, XMP packets and document ID from PDFs before you share them, one file or several at once.',
  intro:
    'A PDF usually records more about where it came from than its pages show: the author’s name, the program and version that made it, when it was created and last changed, an XMP packet repeating all of that, and an ID that ties copies of the file together. Drop one or more PDFs here and each comes back with all of it removed.\n\nThe pages themselves are kept as they are, with their text, images, links, bookmarks and form fields. Each file is listed with what was found in it before you download the cleaned copy.',
  keywords: [
    'strip author',
    'anonymize',
    'scrub',
    'clean pdf',
    'xmp',
    'document properties',
    'hide author name',
    'privacy',
    'producer',
    'creation date',
  ],
  related: [
    'pdf/pdf-metadata-editor',
    'pdf/pdf-attachment-extractor',
    'pdf/pdf-size-analyzer',
    'pdf/pdf-structure-inspector',
    'pdf/redact-pdf',
    'pdf/rasterize-pdf',
  ],
  flags: { heavy: true },
  howItWorks: [
    'Each PDF is opened in your browser; nothing is uploaded.',
    'The document information fields (title, author, subject, keywords, creator, producer and dates), every XMP packet in the file, the document ID, and the private data editing programs leave on pages (PieceInfo and LastModified) are deleted.',
    'Objects that nothing in the document refers to any more, such as leftovers from earlier edits, are dropped as well, and the file is saved again.',
  ],
  faq: [
    {
      q: 'What is still in the file afterwards?',
      a: 'Everything on the pages: the text, the images and the fonts, whose names can hint at the software used. Comments keep the name of whoever wrote them, and the file name is unchanged. Rename the file, and remove comments with another tool, if those matter too.',
    },
    {
      q: 'Will it break a digital signature?',
      a: 'Yes. A signature covers the file exactly as it was signed, and this tool rewrites the file, so a signed PDF will show its signature as no longer valid.',
    },
    {
      q: 'Can it clean a password-protected PDF?',
      a: 'No. An encrypted file is refused with a message saying so. Remove the password first, then clean the copy.',
    },
    {
      q: 'Why did the file size change?',
      a: 'The file is written out again in a compact layout and leftovers are dropped, so it is often a little smaller. Nothing on the pages is recompressed.',
    },
    {
      q: 'How many files, and how large?',
      a: 'Up to 50 PDFs at once, each up to 300 MB. Several files come back together in one zip.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    action: 'Remove metadata',
    intent: 'protect',
    relevance: 35,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024, maxFiles: 50 },
});
