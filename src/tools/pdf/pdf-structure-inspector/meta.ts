import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pdf-structure-inspector',
  category: 'pdf',
  title: 'PDF Structure Inspector',
  description:
    'One report on what a PDF contains: version, encryption, page sizes, fonts, images, attachments, bookmarks, forms, scripts and tagging.',
  intro:
    'When a PDF misbehaves, or before you send one on, it helps to see what is really inside it. Drop a PDF here for a single report: the version and page sizes, whether it is encrypted or carries JavaScript, how many times it was updated, its fonts and how many are missing, the color models of its images, its output intent, attached files, bookmarks, form fields, annotations, tagging and language, and any PDF/A, PDF/X or PDF/UA claim.\n\nFor detail on one area, switch Report on: Version adds the encryption method and the permissions set, Fonts lists every font with its type and embedding, and Color spaces lists every image. The same file is shown again; you do not choose it twice. It is read on your device and is never uploaded.',
  keywords: [
    'pdf info',
    'pdf properties',
    'analyze pdf',
    'pdf internals',
    'what is in this pdf',
    'pdf attachments',
    'pdf javascript',
    'pdf bookmarks',
    'pdf forms',
    'pdfinfo',
    'pdf audit',
  ],
  related: [
    'pdf/pdf-version-checker',
    'pdf/pdf-font-inspector',
    'pdf/pdf-color-space-inspector',
    'pdf/pdf-attachment-extractor',
    'pdf/pdf-metadata-editor',
    'pdf/pdf-page-dimensions',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'The header, encryption dictionary and linearization are read straight from the bytes, so an encrypted file still gives its version and encryption method.',
    'The document catalog gives tagging, language, bookmarks, form fields, document-level JavaScript, attachments, output intents and the XMP metadata in which standard claims are written.',
    'Every page’s resources are followed into forms, patterns and annotation appearances to count fonts and images once each, however many pages share them.',
  ],
  faq: [
    {
      q: 'Why is JavaScript flagged?',
      a: 'Scripts that run when a file opens are legitimate in some forms but are also a common way to misuse PDFs. Knowing they are there lets you decide whether to trust the file. This tool never runs them.',
    },
    {
      q: 'What does “saved revisions” mean?',
      a: 'A PDF can be changed by appending to the end of the file. Each such incremental update adds a revision, and the content it replaced can often still be recovered from the earlier part of the file.',
    },
    {
      q: 'Can it read an encrypted PDF?',
      a: 'It reports the version, the encryption method and the file size. The rest is hidden until the password is removed, and in files that keep it, text such as the title is never shown in ciphertext.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 300 MB are accepted. The whole file is read in the background, so large or very complex files take a few seconds.',
    },
  ],
  accepts: {
    kinds: ['application/pdf'],
    maxFiles: 1,
    action: 'Inspect structure',
    intent: 'inspect',
    relevance: 25,
  },
  limits: { maxInputBytes: 300 * 1024 * 1024, warnBytes: 80 * 1024 * 1024 },
});
