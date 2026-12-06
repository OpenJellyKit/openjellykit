import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-metadata-editor',
  category: 'pdf',
  title: 'PDF Metadata Editor',
  description:
    'See and change a PDF’s title, author, subject, keywords, creator, producer and dates, then save a copy.',
  intro:
    'The title a PDF shows in a browser tab or a search result usually comes from its document properties, not its file name, and those properties often still say “Microsoft Word - draft3.docx” or name someone who left long ago. Open a PDF to see all eight standard fields, change any of them, clear the ones you do not want, and save an edited copy.\n\nText in any language works, accents, Cyrillic, Chinese and emoji included. Dates are shown and typed in a plain form such as 2024-03-01 14:05 +01:00. Fields you leave alone are kept exactly as they were.',
  keywords: [
    'document properties',
    'change pdf title',
    'pdf author',
    'edit properties',
    'xmp',
    'creation date',
    'producer',
    'keywords',
    'rename title',
  ],
  related: [
    'pdf/remove-pdf-metadata',
    'pdf/pdf-structure-inspector',
    'pdf/pdf-attachment-extractor',
    'pdf/pdf-version-checker',
    'pdf/pdf-size-analyzer',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The PDF is opened in your browser and its document information fields are read; nothing is uploaded.',
    'Only the fields you change are written. An emptied field is removed from the file, and text is stored in a form that keeps every script intact.',
    'Many PDFs keep a second copy of these values in an XMP packet, which some readers prefer. By default that copy is removed, so the values you typed are the ones every reader shows.',
  ],
  faq: [
    {
      q: 'Why does my PDF viewer still show the old title?',
      a: 'Some viewers read the XMP copy of the metadata rather than the document fields. Keep “Remove the XMP copy” switched on and the old values are gone from the file. Some viewers also show the file name instead of the title; that is a viewer setting.',
    },
    {
      q: 'Does editing the metadata change the pages?',
      a: 'No. The pages, links, bookmarks and form fields are kept. The file is written out again, though, so a digital signature in it will no longer verify.',
    },
    {
      q: 'What date formats can I type?',
      a: 'Year, month and day with dashes, then an optional time and time zone: 2024-03-01, 2024-03-01 14:05, or 2024-03-01 14:05:09 +01:00. Z or UTC also work as the zone. A date without a zone is saved without one. Leave the field empty to remove the date.',
    },
    {
      q: 'Can it edit a password-protected PDF?',
      a: 'No. An encrypted file is refused with a message saying so. Remove the password first, then edit the copy.',
    },
    {
      q: 'How large a file can it open?',
      a: 'Up to 300 MB. Larger files take a few seconds to read, because the whole file is opened in your browser.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Edit properties',
    intent: 'edit',
    relevance: 30,
    demoteWhen: ['encrypted'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 100 * 1024 * 1024 },
});
